import { model, Schema, type InferSchemaType } from 'mongoose'

const studentStudyPreferenceSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  dailyTargetMinutes: { type: Number, enum: [15, 30, 45, 60, 90, 120], default: 60 },
}, { timestamps: true, versionKey: false })

export type StudentStudyPreferenceDocument = InferSchemaType<typeof studentStudyPreferenceSchema>
export const StudentStudyPreference = model('StudentStudyPreference', studentStudyPreferenceSchema)
