import type { Types } from 'mongoose'

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: Types.ObjectId; sessionId: Types.ObjectId; role: 'student'|'admin' }
    }
  }
}
export {}
