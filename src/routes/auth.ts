import express from 'express'
import { AdminAuth, allowedOrigin, COOKIE, passwordRule, secureTransport, SESSION_MS, validPassword } from '../admin-auth.js'

const json = express.json({ limit: '4kb' })

export function requireAdmin(auth: AdminAuth): express.RequestHandler {
  return (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!auth.authorized(req)) {
      res.status(403).json({ error: 'Forbidden' })
      return
    }
    next()
  }
}

export function authentication(auth: AdminAuth, change = false): express.RequestHandler {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (!allowedOrigin(req) || !req.is('application/json')) {
      res.status(403).json({ error: 'Use HTTPS or connect from localhost.' })
      return
    }
    if (change && !validPassword(req.body?.newPassword)) {
      res.status(400).json({ error: passwordRule })
      return
    }
    try {
      const result = await auth.authenticate(req.body?.password, change ? req.body.newPassword : undefined)
      if (result === 'locked') res.status(403).json({ error: 'Set the administrator password on the router host first.' })
      else if (result === 'limited') res.status(429).json({ error: 'Please wait a minute before trying again.' })
      else if (result === 'denied') res.status(401).json({ error: 'Incorrect password.' })
      else {
        if (result === 'changed') res.clearCookie(COOKIE)
        else res.cookie(COOKIE, result.token, {
          httpOnly: true, sameSite: 'strict', secure: secureTransport(req), maxAge: SESSION_MS,
        })
        res.json({ ok: true })
      }
    } catch {
      res.status(500).json({ error: 'Could not save credentials.' })
    }
  }
}

export function securityRoutes(auth: AdminAuth) {
  const router = express.Router()
  router.get('/', (_req, res) => res.json(auth.status()))
  router.post('/password', json, authentication(auth, true))
  router.post('/key', (_req, res) => res.json({ key: auth.changeKey(true) }))
  router.delete('/key', (_req, res) => {
    auth.changeKey(false)
    res.json({ ok: true })
  })
  router.delete('/sessions', (_req, res) => {
    auth.logout()
    res.clearCookie(COOKIE).json({ ok: true })
  })
  router.post('/logout', (req, res) => {
    auth.logout(req)
    res.clearCookie(COOKIE).json({ ok: true })
  })
  const failed: express.ErrorRequestHandler = (_error, _req, res, _next) => {
    res.status(500).json({ error: 'Could not update administrator settings.' })
  }
  router.use(failed)
  return router
}
