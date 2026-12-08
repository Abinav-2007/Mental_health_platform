import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { authRouter } from './routes/auth.js';
import { checkInRouter } from './routes/checkIn.js';
import { journalRouter } from './routes/journal.js';
import { chatRouter } from './routes/chat.js';
import { activityRouter } from './routes/activity.js';
import { habitRouter } from './routes/habit.js';
import { reportRouter } from './routes/report.js';
import { sessionRouter } from './routes/session.js';
import { eventRouter } from './routes/event.js';
import { consentRouter } from './routes/consent.js';
import { errorHandler } from './middleware/errorHandler.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());
app.use(cookieParser());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/consent', consentRouter);
app.use('/api/checkins', checkInRouter);
app.use('/api/journals', journalRouter);
app.use('/api/chat', chatRouter);
app.use('/api/activities', activityRouter);
app.use('/api/habits', habitRouter);
app.use('/api/reports', reportRouter);
app.use('/api/sessions', sessionRouter);
app.use('/api/events', eventRouter);

app.use(errorHandler);

// Only start server if not in test environment
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;
