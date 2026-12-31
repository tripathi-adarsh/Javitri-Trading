'use strict'
const { Op } = require('sequelize')
const Offer  = require('../models/Offer')
const { audit } = require('../utils/auditLogger')

function serialize(row) {
  return {
    id:           row.id,
    title:        row.title,
    discountText: row.discount_text,
    subtitle:     row.subtitle,
    offerCode:    row.offer_code || null,
    note:         row.note || null,
    startsAt:     row.starts_at,
    endsAt:       row.ends_at,
    isActive:     Boolean(row.is_active),
    emoji:        row.emoji || '🎉',
    themeColor:   row.theme_color || '#1d4ed8',
    createdAt:    row.created_at,
    updatedAt:    row.updated_at,
  }
}

/* ── GET /api/v1/offers/active  (public)
   Returns the single currently-live offer, or null.
   An offer is "live" when:
     - is_active = true
     - current UTC time is between starts_at and ends_at
*/
exports.getActiveOffer = async (_req, res, next) => {
  try {
    const now = new Date()
    const offer = await Offer.findOne({
      where: {
        is_active: true,
        starts_at: { [Op.lte]: now },
        ends_at:   { [Op.gte]: now },
      },
      order: [['starts_at', 'DESC']],
    })
    res.json({ success: true, data: { offer: offer ? serialize(offer) : null } })
  } catch (err) {
    next(err)
  }
}

/* ── GET /api/v1/offers  (admin) */
exports.listOffers = async (_req, res, next) => {
  try {
    const rows = await Offer.findAll({ order: [['created_at', 'DESC']] })
    res.json({ success: true, data: { offers: rows.map(serialize) } })
  } catch (err) {
    next(err)
  }
}

/* ── POST /api/v1/offers  (admin) */
exports.createOffer = async (req, res, next) => {
  try {
    const {
      title, discountText, subtitle, offerCode, note,
      startsAt, endsAt, isActive, emoji, themeColor,
    } = req.body

    if (!String(title || '').trim())        return res.status(422).json({ success: false, message: 'title is required' })
    if (!String(discountText || '').trim()) return res.status(422).json({ success: false, message: 'discountText is required' })
    if (!startsAt || !endsAt)              return res.status(422).json({ success: false, message: 'startsAt and endsAt are required' })
    if (new Date(startsAt) >= new Date(endsAt)) {
      return res.status(422).json({ success: false, message: 'endsAt must be after startsAt' })
    }

    const row = await Offer.create({
      title:               String(title).trim(),
      discount_text:       String(discountText).trim(),
      subtitle:            String(subtitle || 'on All Investment Plans').trim(),
      offer_code:          offerCode ? String(offerCode).trim().toUpperCase() : null,
      note:                note ? String(note).trim() : null,
      starts_at:           new Date(startsAt),
      ends_at:             new Date(endsAt),
      is_active:           Boolean(isActive),
      emoji:               emoji ? String(emoji).trim() : '🎉',
      theme_color:         themeColor ? String(themeColor).trim() : '#1d4ed8',
      created_by_user_id:  req.userId || null,
      updated_by_user_id:  req.userId || null,
    })

    await audit({ actorUserId: req.userId, action: 'OFFER_CREATED', entityType: 'offer', entityId: row.id, metadata: { title: row.title }, req })

    res.status(201).json({ success: true, message: 'Offer created', data: { offer: serialize(row) } })
  } catch (err) {
    next(err)
  }
}

/* ── PUT /api/v1/offers/:id  (admin) */
exports.updateOffer = async (req, res, next) => {
  try {
    const row = await Offer.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Offer not found' })

    const {
      title, discountText, subtitle, offerCode, note,
      startsAt, endsAt, isActive, emoji, themeColor,
    } = req.body

    const up = { updated_by_user_id: req.userId || null }
    if (title        !== undefined) up.title         = String(title).trim()
    if (discountText !== undefined) up.discount_text  = String(discountText).trim()
    if (subtitle     !== undefined) up.subtitle       = String(subtitle).trim()
    if (offerCode    !== undefined) up.offer_code     = offerCode ? String(offerCode).trim().toUpperCase() : null
    if (note         !== undefined) up.note           = note ? String(note).trim() : null
    if (startsAt     !== undefined) up.starts_at      = new Date(startsAt)
    if (endsAt       !== undefined) up.ends_at        = new Date(endsAt)
    if (isActive     !== undefined) up.is_active      = Boolean(isActive)
    if (emoji        !== undefined) up.emoji          = String(emoji).trim() || '🎉'
    if (themeColor   !== undefined) up.theme_color    = String(themeColor).trim()

    if (up.starts_at && up.ends_at && up.starts_at >= up.ends_at) {
      return res.status(422).json({ success: false, message: 'endsAt must be after startsAt' })
    }

    await row.update(up)
    await audit({ actorUserId: req.userId, action: 'OFFER_UPDATED', entityType: 'offer', entityId: row.id, metadata: { title: row.title, isActive: row.is_active }, req })

    res.json({ success: true, message: 'Offer updated', data: { offer: serialize(row) } })
  } catch (err) {
    next(err)
  }
}

/* ── DELETE /api/v1/offers/:id  (admin) */
exports.deleteOffer = async (req, res, next) => {
  try {
    const row = await Offer.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Offer not found' })
    const snap = { id: row.id, title: row.title }
    await row.destroy()
    await audit({ actorUserId: req.userId, action: 'OFFER_DELETED', entityType: 'offer', entityId: snap.id, metadata: snap, req })
    res.json({ success: true, message: 'Offer deleted' })
  } catch (err) {
    next(err)
  }
}
