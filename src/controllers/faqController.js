'use strict'
const { FaqItem } = require('../models/index')
const { DEFAULT_FAQS } = require('../utils/defaultFaqs')
const { audit } = require('../utils/auditLogger')

const LEGACY_V1_Q1 = 'What is the plan duration, and how do Saturday, Sunday, and market holidays affect payouts?'
const LEGACY_V2_Q2 = 'What is the guarantee on returns and company authenticity?'

async function ensureSeededFaqs() {
  const { Op } = require('sequelize')
  const count = await FaqItem.count()
  if (count === 0) {
    await FaqItem.bulkCreate(DEFAULT_FAQS)
    return
  }
  const anyAdminEdit = await FaqItem.count({
    where: { updated_by_user_id: { [Op.ne]: null } },
  })
  if (anyAdminEdit === 0) {
    const untouchedV1 = await FaqItem.findOne({
      where: { question_en: LEGACY_V1_Q1, updated_by_user_id: null },
    })
    const untouchedV2 = await FaqItem.findOne({
      where: {
        question_en: LEGACY_V2_Q2,
        has_financial_disclaimer: true,
        updated_by_user_id: null,
      },
    })
    if (untouchedV1 || untouchedV2) {
      await FaqItem.destroy({ where: {} })
      await FaqItem.bulkCreate(DEFAULT_FAQS)
    }
  }
}

function serializeFaq(row) {
  return {
    id: row.id,
    category: row.category || 'General',
    questionEn: row.question_en,
    questionHi: row.question_hi,
    answerEn: row.answer_en,
    answerHi: row.answer_hi,
    hasFinancialDisclaimer: Boolean(row.has_financial_disclaimer),
    needsConfirmation: Boolean(row.needs_confirmation),
    sortOrder: Number(row.sort_order || 0),
    isActive: Boolean(row.is_active),
    updatedAt: row.updated_at,
  }
}

exports.listPublicFaqs = async (_req, res, next) => {
  try {
    await ensureSeededFaqs()
    const rows = await FaqItem.findAll({
      where: { is_active: true },
      order: [['sort_order', 'ASC'], ['created_at', 'ASC']],
    })
    res.json({
      success: true,
      data: { faqs: rows.map(serializeFaq) },
    })
  } catch (err) {
    next(err)
  }
}

exports.listAdminFaqs = async (_req, res, next) => {
  try {
    await ensureSeededFaqs()
    const rows = await FaqItem.findAll({
      order: [['sort_order', 'ASC'], ['created_at', 'ASC']],
    })
    res.json({
      success: true,
      data: { faqs: rows.map(serializeFaq) },
    })
  } catch (err) {
    next(err)
  }
}

exports.createFaq = async (req, res, next) => {
  try {
    const {
      category = 'General',
      questionEn,
      questionHi,
      answerEn,
      answerHi,
      hasFinancialDisclaimer = false,
      needsConfirmation = false,
      sortOrder = 0,
      isActive = true,
    } = req.body

    if (!String(questionEn || '').trim() || !String(questionHi || '').trim() || !String(answerEn || '').trim() || !String(answerHi || '').trim()) {
      return res.status(422).json({
        success: false,
        message: 'Both English and Hindi questions and answers are required.',
      })
    }

    const row = await FaqItem.create({
      category: String(category).trim() || 'General',
      question_en: String(questionEn).trim(),
      question_hi: String(questionHi).trim(),
      answer_en: String(answerEn).trim(),
      answer_hi: String(answerHi).trim(),
      has_financial_disclaimer: Boolean(hasFinancialDisclaimer),
      needs_confirmation: Boolean(needsConfirmation),
      sort_order: Number(sortOrder) || 0,
      is_active: Boolean(isActive),
      updated_by_user_id: req.userId || null,
    })

    await audit({
      actorUserId: req.userId,
      action: 'FAQ_CREATED',
      entityType: 'faq_item',
      entityId: row.id,
      metadata: { category: row.category, questionEn: row.question_en },
      req,
    })

    res.status(201).json({
      success: true,
      message: 'FAQ created',
      data: { faq: serializeFaq(row) },
    })
  } catch (err) {
    next(err)
  }
}

exports.updateFaq = async (req, res, next) => {
  try {
    const row = await FaqItem.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'FAQ not found' })

    const {
      category,
      questionEn,
      questionHi,
      answerEn,
      answerHi,
      hasFinancialDisclaimer,
      needsConfirmation,
      sortOrder,
      isActive,
    } = req.body

    const updates = { updated_by_user_id: req.userId || null }
    if (category !== undefined) updates.category = String(category).trim() || 'General'
    if (questionEn !== undefined) {
      if (!String(questionEn).trim()) return res.status(422).json({ success: false, message: 'questionEn cannot be empty' })
      updates.question_en = String(questionEn).trim()
    }
    if (questionHi !== undefined) {
      if (!String(questionHi).trim()) return res.status(422).json({ success: false, message: 'questionHi cannot be empty' })
      updates.question_hi = String(questionHi).trim()
    }
    if (answerEn !== undefined) {
      if (!String(answerEn).trim()) return res.status(422).json({ success: false, message: 'answerEn cannot be empty' })
      updates.answer_en = String(answerEn).trim()
    }
    if (answerHi !== undefined) {
      if (!String(answerHi).trim()) return res.status(422).json({ success: false, message: 'answerHi cannot be empty' })
      updates.answer_hi = String(answerHi).trim()
    }
    if (hasFinancialDisclaimer !== undefined) updates.has_financial_disclaimer = Boolean(hasFinancialDisclaimer)
    if (needsConfirmation !== undefined) updates.needs_confirmation = Boolean(needsConfirmation)
    if (sortOrder !== undefined) updates.sort_order = Number(sortOrder) || 0
    if (isActive !== undefined) updates.is_active = Boolean(isActive)

    await row.update(updates)

    await audit({
      actorUserId: req.userId,
      action: 'FAQ_UPDATED',
      entityType: 'faq_item',
      entityId: row.id,
      metadata: { category: row.category, questionEn: row.question_en },
      req,
    })

    res.json({
      success: true,
      message: 'FAQ updated',
      data: { faq: serializeFaq(row) },
    })
  } catch (err) {
    next(err)
  }
}

exports.deleteFaq = async (req, res, next) => {
  try {
    const row = await FaqItem.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'FAQ not found' })

    const snapshot = { id: row.id, questionEn: row.question_en }
    await row.destroy()

    await audit({
      actorUserId: req.userId,
      action: 'FAQ_DELETED',
      entityType: 'faq_item',
      entityId: snapshot.id,
      metadata: snapshot,
      req,
    })

    res.json({ success: true, message: 'FAQ deleted' })
  } catch (err) {
    next(err)
  }
}

exports.resetDefaultFaqs = async (req, res, next) => {
  try {
    await FaqItem.destroy({ where: {} })
    const created = await FaqItem.bulkCreate(DEFAULT_FAQS)
    await audit({
      actorUserId: req.userId,
      action: 'FAQ_RESET_DEFAULTS',
      entityType: 'faq_item',
      entityId: null,
      metadata: { count: created.length },
      req,
    })
    res.json({
      success: true,
      message: 'Default 10 FAQs restored.',
      data: { faqs: created.map(serializeFaq) },
    })
  } catch (err) {
    next(err)
  }
}

exports.ensureSeededFaqs = ensureSeededFaqs
