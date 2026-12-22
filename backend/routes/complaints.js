
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const Complaint = require('../models/Complaint');
const { verifyToken, authorizeRoles } = require('../middleware/auth');

const {
    analyzeComplaintWithAI
} = require('../Services/aiService');

const router = express.Router();

// ==========================================
// UPLOAD CONFIGURATION
// ==========================================

const uploadDir = path.join(__dirname, '..', 'uploads');

fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, uploadDir);
    },

    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();

        cb(
            null,
            `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`
        );
    }
});

const upload = multer({
    storage,

    limits: {
        fileSize: 5 * 1024 * 1024
    },

    fileFilter: (_req, file, cb) => {
        const allowedTypes = [
            'image/jpeg',
            'image/png',
            'image/webp'
        ];

        if (allowedTypes.includes(file.mimetype)) {
            return cb(null, true);
        }

        return cb(
            new Error('Only JPG, PNG and WEBP images are allowed')
        );
    }
});

// ==========================================
// AI ANALYSIS FUNCTION
// ==========================================

async function analyzeWithAI({
    title,
    description,
    category,
    location,
    filePath,
    mimeType
}) {
    return await analyzeComplaintWithAI({
        title,
        description,
        category,
        location: {
            address: location || ''
        },
        imagePath: filePath,
        mimeType
    });
}

// ==========================================
// AI IMAGE ANALYSIS API
// POST /api/complaints/analyze
// ==========================================

router.post(
    '/analyze',
    verifyToken,
    upload.single('image'),
    async (req, res) => {
        try {
            const {
                title = '',
                description = '',
                location = '',
                category = ''
            } = req.body;

            if (!title && !description && !req.file) {
                return res.status(400).json({
                    success: false,
                    message: 'Provide complaint details or an image'
                });
            }

            const analysis = await analyzeWithAI({
                title,
                description,
                category,
                location,
                filePath: req.file?.path,
                mimeType: req.file?.mimetype
            });

            return res.status(200).json({
                success: true,
                message: 'Complaint AI analysis completed',
                analysis
            });

        } catch (error) {
            console.error('AI Analysis Error:', error);

            return res.status(500).json({
                success: false,
                message: 'AI analysis failed',
                error: error.message
            });
        }
    }
);

// ==========================================
// CREATE COMPLAINT
// POST /api/complaints
// ==========================================

router.post(
    '/',
    verifyToken,
    upload.single('image'),
    async (req, res) => {
        try {
            const {
                title,
                description,
                category,
                priority,
                location
            } = req.body;

            if (!title || !description) {
                return res.status(400).json({
                    success: false,
                    message: 'Title and description are required'
                });
            }

            console.log('Processing new civic complaint...');

            const aiResult = await analyzeWithAI({
                title,
                description,
                category,
                location,
                filePath: req.file?.path,
                mimeType: req.file?.mimetype
            });

            console.log('AI Analysis Result:', aiResult);

            const trackingId =
                `CF-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

            const complaint = await Complaint.create({
                trackingId,

                title,
                description,

                category:
                    aiResult.category || 'Other',

                priority:
                    priority || aiResult.priority || 'Medium',

                department:
                    aiResult.department || 'Unassigned',

                location:
                    location || '',

                imageUrl:
                    req.file
                        ? `/uploads/${req.file.filename}`
                        : '',

                aiAnalysis:
                    aiResult.aiAnalysis,

                createdBy:
                    req.user.id
            });

            return res.status(201).json({
                success: true,
                message: 'Complaint submitted successfully',
                complaint
            });

        } catch (error) {
            console.error('Create Complaint Error:', error);

            return res.status(500).json({
                success: false,
                message: 'Failed to create complaint',
                error: error.message
            });
        }
    }
);

// ==========================================
// GET ALL COMPLAINTS
// GET /api/complaints
// ==========================================

router.get('/', verifyToken, async (req, res) => {
    try {
        const filter = [
            'admin',
            'staff',
            'officer'
        ].includes(req.user.role)
            ? {}
            : {
                createdBy: req.user.id
            };

        const complaints = await Complaint.find(filter)
            .populate('createdBy', 'name email role')
            .populate('assignedTo', 'name email department')
            .sort({
                createdAt: -1
            });

        return res.status(200).json({
            success: true,
            count: complaints.length,
            complaints
        });

    } catch (error) {
        console.error('Get Complaints Error:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to fetch complaints',
            error: error.message
        });
    }
});

// ==========================================
// TRACK COMPLAINT
// GET /api/complaints/track/:trackingId
// ==========================================

router.get('/track/:trackingId', async (req, res) => {
    try {
        const complaint = await Complaint.findOne({
            trackingId: req.params.trackingId.toUpperCase()
        }).select('-createdBy -assignedTo');

        if (!complaint) {
            return res.status(404).json({
                success: false,
                message: 'Tracking ID not found'
            });
        }

        return res.status(200).json({
            success: true,
            complaint
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Tracking failed',
            error: error.message
        });
    }
});

// ==========================================
// UPDATE COMPLAINT
// PATCH /api/complaints/:id
// ==========================================

router.patch(
    '/:id',
    verifyToken,
    authorizeRoles('admin', 'staff'),
    async (req, res) => {
        try {
            const {
                status,
                department,
                assignedTo,
                priority
            } = req.body;

            const complaint = await Complaint.findByIdAndUpdate(
                req.params.id,
                {
                    ...(status ? { status } : {}),
                    ...(department ? { department } : {}),
                    ...(assignedTo !== undefined ? { assignedTo } : {}),
                    ...(priority ? { priority } : {})
                },
                {
                    new: true,
                    runValidators: true
                }
            );

            if (!complaint) {
                return res.status(404).json({
                    success: false,
                    message: 'Complaint not found'
                });
            }

            return res.status(200).json({
                success: true,
                message: 'Complaint updated successfully',
                complaint
            });

        } catch (error) {
            console.error('Update Complaint Error:', error);

            return res.status(500).json({
                success: false,
                message: 'Failed to update complaint',
                error: error.message
            });
        }
    }
);

module.exports = router;
