import { model, Schema, type InferSchemaType } from 'mongoose'

const studentStudySessionSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  durationSeconds: { type: Number, required: true, min: 60, max: 14400 },
  idempotencyKey: { type: String, default: undefined, maxlength: 128 },
  completedAt: { type: Date, required: true, default: Date.now, index: true },
}, { timestamps: true, versionKey: false })

studentStudySessionSchema.index({ studentId: 1, completedAt: -1 })
export type StudentStudySessionDocument = InferSchemaType<typeof studentStudySessionSchema>
export const StudentStudySession = model('StudentStudySession', studentStudySessionSchema)
