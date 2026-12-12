import express from 'express'
import { HookError } from '../hooks/actions.js'
import type { HookService } from '../hooks/service.js'

export function hookRoutes(hooks: HookService) {
  const router = express.Router()
  router.use(express.json({ limit: '64kb' }))
  router.get('/', (_req, res) => res.json(hooks.list()))
  router.post('/', (req, res, next) => {
    hooks.save(req.body).then(id => res.status(201).json({ id }), next)
  })
  router.put('/:id', (req, res, next) => {
    hooks.save(req.body, req.params.id).then(id => res.json({ id }), next)
  })
  router.delete('/:id', (req, res, next) => {
    hooks.remove(req.params.id).then(() => res.sendStatus(204), next)
  })
  router.post('/:id/:action', (req, res, next) => {
    const { id, action } = req.params
    if (action !== 'test' && action !== 'manual' && action !== 'retry') return next()
    hooks.run(id, action, req.body?.deliveryId).then(deliveryId => res.status(202).json({ deliveryId }), next)
  })
  const failed: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HookError) res.status(400).json({ error: error.message })
    else if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      res.status(400).json({ error: 'Invalid or oversized JSON.' })
    } else res.status(500).json({ error: 'Could not save hook state.' })
  }
  router.use(failed)
  return router
}
