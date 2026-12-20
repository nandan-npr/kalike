import { Router } from 'express'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute } from '../http/errors.js'
import { AuditLog } from '../models/AuditLog.js'
import { getAdminCounts } from '../services/audit.js'

const router=Router()
router.use(requireAuth,requireRole('admin'))
router.get('/dashboard',asyncRoute(async(req,res)=>{
  const [counts,recentActions]=await Promise.all([getAdminCounts(),AuditLog.find().sort({createdAt:-1}).limit(10).select('action resourceType resourceId createdAt').lean()])
  res.json({data:{counts,recentActions}})
}))

export default router
