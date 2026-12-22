require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const authRoutes = require('./routes/auth');
const complaintRoutes = require('./routes/complaints');
const legacyComplaintRoutes = require('./routes/legacyComplaintRoutes');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.get('/health', (_req, res) => res.json({ success: true, ok: true }));
app.get('/api/health', (_req, res) => res.json({ status: 'ok', dbState: mongoose.connection.readyState }));

app.use('/api/auth', authRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/legacy/complaints', legacyComplaintRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

connectDB()
    .then(() => {
        const server = app.listen(PORT, () => {
            console.log(`CivicFix AI running at http://localhost:${PORT}`);
        });
        server.on('error', (err) => {
            if (err.code === 'EADDRINUSE') {
                console.error(`Port ${PORT} is already in use. Stop the other process or change PORT in .env.`);
                process.exit(1);
            }
            throw err;
        });
    })
    .catch((err) => {
        console.error('Startup failed:', err.message);
        process.exit(1);
    });

module.exports = app;