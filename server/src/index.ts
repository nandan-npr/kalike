import { connectDatabase } from './config/database.js'
import app from './app.js'

// Vercel's Express adapter needs the application itself as the module export.
// Keep the database connection in the module initialization so the function
// is ready before it handles its first request.
await connectDatabase()

export default app
