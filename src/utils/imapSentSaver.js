'use strict'
const net = require('node:net')
const tls = require('node:tls')

const DEFAULT_TIMEOUT_MS = 15000
const SENT_FOLDER_CANDIDATES = [
  'INBOX.Sent',
  'Sent',
  'Sent Items',
  'Sent Messages',
  'INBOX.Sent Items',
  'INBOX.Sent Messages',
]

function quoteImapString(str) {
  return `"${String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function toImapArg(str) {
  const s = String(str ?? '')
  if (/^[\x20-\x7e]*$/.test(s)) {
    return { type: 'text', text: quoteImapString(s) }
  }
  return { type: 'literal', buffer: Buffer.from(s, 'utf8') }
}

function unquoteImapString(token) {
  if (!token) return ''
  if (token.startsWith('"') && token.endsWith('"') && token.length >= 2) {
    return token.slice(1, -1).replace(/\\(["\\])/g, '$1')
  }
  return token
}

function readImapToken(str, startIdx) {
  let i = startIdx
  while (i < str.length && str[i] === ' ') i += 1
  if (i >= str.length) return { token: '', nextIdx: i }

  if (str[i] === '"') {
    let out = '"'
    i += 1
    while (i < str.length) {
      const ch = str[i]
      if (ch === '\\' && i + 1 < str.length) {
        out += ch + str[i + 1]
        i += 2
        continue
      }
      out += ch
      i += 1
      if (ch === '"') break
    }
    return { token: out, nextIdx: i }
  }

  let end = i
  while (end < str.length && str[end] !== ' ') end += 1
  return { token: str.slice(i, end), nextIdx: end }
}

function parseListLine(line) {
  const match = /^\*\s+LIST\s+\(([^)]*)\)\s+/i.exec(line)
  if (!match) return null

  const flags = match[1].trim().split(/\s+/).filter(Boolean)
  const delimRes = readImapToken(line, match[0].length)
  const delimiter = delimRes.token.toUpperCase() === 'NIL' ? null : unquoteImapString(delimRes.token)

  let restStart = delimRes.nextIdx
  while (restStart < line.length && line[restStart] === ' ') restStart += 1
  const rawName = line.slice(restStart).trim()
  if (!rawName) return null

  const name = rawName.startsWith('"') ? unquoteImapString(rawName) : rawName
  return { flags, delimiter, name }
}

function selectSentMailbox(listEntries, preferredFolder) {
  const entries = Array.isArray(listEntries) ? listEntries : []
  const selectable = entries.filter(
    e => !e.flags.some(f => f.toLowerCase() === '\\noselect')
  )

  if (preferredFolder && preferredFolder.trim()) {
    const target = preferredFolder.trim()
    const exactOrCaseMatch = selectable.find(
      e => e.name.toLowerCase() === target.toLowerCase()
    )
    if (exactOrCaseMatch) return exactOrCaseMatch.name
    if (selectable.length === 0) return target
  }

  const specialUseSent = selectable.find(
    e => e.flags.some(f => f.toLowerCase() === '\\sent')
  )
  if (specialUseSent) return specialUseSent.name

  for (const candidate of SENT_FOLDER_CANDIDATES) {
    const found = selectable.find(
      e => e.name.toLowerCase() === candidate.toLowerCase()
    )
    if (found) return found.name
  }

  if (preferredFolder && preferredFolder.trim()) {
    return preferredFolder.trim()
  }

  const usesInboxPrefix = entries.some(
    e => /^INBOX\./i.test(e.name) || e.delimiter === '.'
  )
  return usesInboxPrefix ? 'INBOX.Sent' : 'Sent'
}

function normalizeCrlf(rawBuffer) {
  const buf = Buffer.isBuffer(rawBuffer) ? rawBuffer : Buffer.from(rawBuffer)
  let hasBareLf = false
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0x0a && (i === 0 || buf[i - 1] !== 0x0d)) {
      hasBareLf = true
      break
    }
  }
  if (!hasBareLf) return buf

  const chunks = []
  let start = 0
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0x0a && (i === 0 || buf[i - 1] !== 0x0d)) {
      if (i > start) chunks.push(buf.subarray(start, i))
      chunks.push(Buffer.from('\r\n'))
      start = i + 1
    }
  }
  if (start < buf.length) chunks.push(buf.subarray(start))
  return Buffer.concat(chunks)
}

function validateMimeMessage(rawBuffer) {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
    throw new Error('Cannot append empty email content to IMAP Sent folder.')
  }
  const sepIdx = rawBuffer.indexOf('\r\n\r\n')
  if (sepIdx <= 0) {
    throw new Error('Invalid RFC-2822 MIME message: missing header/body separator.')
  }
  const headersText = rawBuffer.subarray(0, sepIdx).toString('utf8')
  const hasFrom = /^From:/im.test(headersText)
  const hasSubjectOrTo = /^(Subject|To):/im.test(headersText)
  if (!hasFrom || !hasSubjectOrTo) {
    throw new Error('Invalid RFC-2822 MIME message: missing required From/Subject/To headers.')
  }
}

/**
 * Minimal RFC 3501 IMAP client focused on LOGIN -> LIST -> APPEND (\Seen) -> LOGOUT.
 */
class ImapSession {
  constructor(socket, timeoutMs = DEFAULT_TIMEOUT_MS) {
    this.socket = socket
    this.timeoutMs = timeoutMs
    this.buffer = Buffer.alloc(0)
    this.pendingLiteralBytes = 0
    this.currentParts = []
    this.lineQueue = []
    this.lineWaiter = null
    this.closedError = null
    this.loggedOut = false
    this.tagSeq = 0

    if (typeof socket.setTimeout === 'function') {
      socket.setTimeout(timeoutMs)
    }

    socket.on('data', chunk => {
      const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      this.buffer = Buffer.concat([this.buffer, incoming])
      this._drainLines()
    })

    socket.on('timeout', () => {
      this._fail(new Error(`IMAP connection timed out after ${timeoutMs}ms`))
    })

    socket.on('error', err => {
      this._fail(err)
    })

    socket.on('close', () => {
      if (!this.loggedOut) {
        this._fail(new Error('IMAP connection closed unexpectedly'))
      }
    })
  }

  _fail(err) {
    if (!this.closedError) {
      this.closedError = err
    }
    if (this.lineWaiter) {
      const { reject } = this.lineWaiter
      this.lineWaiter = null
      reject(this.closedError)
    }
  }

  _drainLines() {
    while (true) {
      if (this.pendingLiteralBytes > 0) {
        if (this.buffer.length < this.pendingLiteralBytes) break
        const litBuf = this.buffer.subarray(0, this.pendingLiteralBytes)
        this.buffer = this.buffer.subarray(this.pendingLiteralBytes)
        this.pendingLiteralBytes = 0
        this.currentParts.push(quoteImapString(litBuf.toString('utf8')))
        continue
      }

      const lfIdx = this.buffer.indexOf(0x0a)
      if (lfIdx === -1) break

      const endIdx = lfIdx > 0 && this.buffer[lfIdx - 1] === 0x0d ? lfIdx - 1 : lfIdx
      const lineStr = this.buffer.subarray(0, endIdx).toString('utf8')
      this.buffer = this.buffer.subarray(lfIdx + 1)

      const litMatch = /\{(\d+)\}$/.exec(lineStr)
      if (litMatch) {
        this.currentParts.push(lineStr.slice(0, litMatch.index))
        this.pendingLiteralBytes = parseInt(litMatch[1], 10)
        continue
      }

      this.currentParts.push(lineStr)
      const fullLine = this.currentParts.join('')
      this.currentParts = []
      this._emitLine(fullLine)
    }
  }

  _emitLine(line) {
    if (this.lineWaiter) {
      const { resolve } = this.lineWaiter
      this.lineWaiter = null
      resolve(line)
      return
    }
    this.lineQueue.push(line)
  }

  nextLine() {
    if (this.lineQueue.length > 0) {
      return Promise.resolve(this.lineQueue.shift())
    }
    if (this.closedError) {
      return Promise.reject(this.closedError)
    }
    return new Promise((resolve, reject) => {
      this.lineWaiter = { resolve, reject }
    })
  }

  async readGreeting() {
    const line = await this.nextLine()
    if (/^\*\s+(OK|PREAUTH)\b/i.test(line)) {
      return line
    }
    throw new Error(`Unexpected IMAP greeting: ${line}`)
  }

  async runCommand(segments) {
    this.tagSeq += 1
    const tag = `A${String(this.tagSeq).padStart(4, '0')}`
    const untagged = []

    const firstLiteralIdx = segments.findIndex(s => s.type === 'literal')
    let header = `${tag} `
    const endBeforeLiteral = firstLiteralIdx === -1 ? segments.length : firstLiteralIdx
    for (let i = 0; i < endBeforeLiteral; i += 1) {
      header += segments[i].text
    }
    if (firstLiteralIdx !== -1) {
      header += `{${segments[firstLiteralIdx].buffer.length}}`
    }

    this.socket.write(`${header}\r\n`)

    let segIdx = firstLiteralIdx
    while (true) {
      const line = await this.nextLine()

      if (line.startsWith('+') && segIdx !== -1) {
        const litBuf = segments[segIdx].buffer
        let tail = ''
        let nextLitIdx = -1
        for (let i = segIdx + 1; i < segments.length; i += 1) {
          if (segments[i].type === 'literal') {
            nextLitIdx = i
            tail += `{${segments[i].buffer.length}}`
            break
          }
          tail += segments[i].text
        }
        this.socket.write(Buffer.concat([litBuf, Buffer.from(`${tail}\r\n`)]))
        segIdx = nextLitIdx
        continue
      }

      if (line.startsWith(`${tag} `)) {
        const statusMatch = new RegExp(`^${tag}\\s+(OK|NO|BAD)\\b(.*)$`, 'i').exec(line)
        const status = statusMatch ? statusMatch[1].toUpperCase() : 'BAD'
        const message = statusMatch ? statusMatch[2].trim() : line
        if (status !== 'OK') {
          const err = new Error(`IMAP command failed (${status}): ${message}`)
          err.imapStatus = status
          err.imapResponse = line
          throw err
        }
        return { line, message, untagged }
      }

      untagged.push(line)
    }
  }

  close() {
    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy()
    }
  }
}

function defaultCreateSocket({ host, port, secure }) {
  if (secure) {
    return tls.connect({ host, port, servername: host })
  }
  return net.connect({ host, port })
}

async function appendToSentFolder(rawMessageBuffer, imapConfig, options = {}) {
  const {
    host,
    port = 993,
    secure = true,
    user,
    pass,
    sentFolder,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = imapConfig || {}

  if (!host || !user || !pass) {
    throw new Error('IMAP configuration is incomplete (host, user, pass required).')
  }

  const normalizedBuffer = normalizeCrlf(rawMessageBuffer)
  validateMimeMessage(normalizedBuffer)

  const createSocket = options.createSocket || defaultCreateSocket
  const socket = createSocket({ host, port, secure })
  const session = new ImapSession(socket, timeoutMs)

  try {
    await session.readGreeting()

    await session.runCommand([
      { type: 'text', text: 'LOGIN ' },
      toImapArg(user),
      { type: 'text', text: ' ' },
      toImapArg(pass),
    ])

    const listRes = await session.runCommand([
      { type: 'text', text: 'LIST "" "*"' },
    ])
    const mailboxes = listRes.untagged
      .map(parseListLine)
      .filter(Boolean)

    const targetMailbox = selectSentMailbox(mailboxes, sentFolder)

    const doAppend = () => session.runCommand([
      { type: 'text', text: 'APPEND ' },
      toImapArg(targetMailbox),
      { type: 'text', text: ' (\\Seen) ' },
      { type: 'literal', buffer: normalizedBuffer },
    ])

    try {
      await doAppend()
    } catch (err) {
      if (err.imapStatus === 'NO' && /\[TRYCREATE\]/i.test(err.imapResponse || '')) {
        await session.runCommand([
          { type: 'text', text: 'CREATE ' },
          toImapArg(targetMailbox),
        ])
        await doAppend()
      } else {
        throw err
      }
    }

    session.loggedOut = true
    try {
      await session.runCommand([{ type: 'text', text: 'LOGOUT' }])
    } catch {
      // Ignore socket close during LOGOUT after APPEND succeeded
    }

    return { sentFolder: targetMailbox }
  } finally {
    session.close()
  }
}

module.exports = {
  appendToSentFolder,
  parseListLine,
  selectSentMailbox,
  normalizeCrlf,
  validateMimeMessage,
  quoteImapString,
  toImapArg,
  ImapSession,
}
