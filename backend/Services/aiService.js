const fs = require("fs");

const {
    ALLOWED_DEPARTMENTS,
    DEPARTMENT_BY_CATEGORY,
    resolveDepartment
} = require("./routingService");

const ALLOWED_CATEGORIES = [
    "Pothole",
    "Garbage",
    "Waterlogging",
    "Streetlight",
    "Road Damage",
    "Other"
];

const ALLOWED_PRIORITIES = [
    "Low",
    "Medium",
    "High",
    "Critical"
];

function detectCategoryFromText(text) {
    text = (text || "").toLowerCase();

    if (text.includes("pothole")) return "Pothole";
    if (
        text.includes("road") ||
        text.includes("crack") ||
        text.includes("asphalt") ||
        text.includes("highway")
    ) {
        return "Road Damage";
    }
    if (
        text.includes("garbage") ||
        text.includes("trash") ||
        text.includes("dump") ||
        text.includes("waste")
    ) {
        return "Garbage";
    }
    if (
        text.includes("waterlog") ||
        text.includes("flood") ||
        text.includes("drain") ||
        text.includes("sewage") ||
        text.includes("overflow")
    ) {
        return "Waterlogging";
    }
    if (
        text.includes("streetlight") ||
        text.includes("street light") ||
        text.includes("dark") ||
        text.includes("lamp") ||
        text.includes("pole")
    ) {
        return "Streetlight";
    }

    return "Other";
}

function buildFallbackTriage({ title, description, category, location }) {
    const text = `
        ${title || ""}
        ${description || ""}
        ${location?.address || ""}
    `.toLowerCase();

    const resolvedCategory =
        category && ALLOWED_CATEGORIES.includes(category)
            ? category
            : detectCategoryFromText(text);

    const department = resolveDepartment({ category: resolvedCategory });

    let priority = "Medium";
    let priorityReason = `Standard municipal triage for ${resolvedCategory.toLowerCase()} issue.`;

    if (
        text.includes("accident") ||
        text.includes("spark") ||
        text.includes("live wire") ||
        text.includes("hospital") ||
        text.includes("school") ||
        text.includes("deep") ||
        text.includes("major flood") ||
        text.includes("blocked")
    ) {
        priority = "Critical";
        priorityReason = "High immediate safety or major access disruption risk detected.";
    } else if (
        text.includes("overflow") ||
        text.includes("broken") ||
        text.includes("smell") ||
        text.includes("stagnant") ||
        text.includes("traffic")
    ) {
        priority = "High";
        priorityReason = "Elevated public health or traffic impact detected.";
    } else if (
        text.includes("minor") ||
        text.includes("small") ||
        text.includes("occasional")
    ) {
        priority = "Low";
        priorityReason = "Localized, low-urgency issue suitable for scheduled maintenance.";
    }

    const recommendedActions = [
        `Dispatch ${department} field inspector to ${location?.address || "the reported site"}.`,
        "Document before-and-after site photos and log resolution notes.",
        priority === "Critical" || priority === "High"
            ? "Place temporary warning cones or barricades and alert the ward supervisor."
            : "Schedule repair within the standard departmental SLA window."
    ];

    return {
        category: resolvedCategory,
        department,
        priority,
        aiAnalysis: {
            confidence: 0.72,
            priorityReason,
            recommendedActions,
            modelUsed: "rule-based-fallback-v1"
        }
    };
}

async function resolveImageForGemini({ image, imageUrl, imagePath, imageBuffer, mimeType }) {
    const allowedMimeTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/heic",
        "image/heif"
    ];

    if (image?.base64) {
        const type = image.mimeType || mimeType || "image/jpeg";
        if (allowedMimeTypes.includes(type)) {
            return { mimeType: type, base64: image.base64 };
        }
    }

    if (imageBuffer) {
        const type = mimeType || "image/jpeg";
        if (allowedMimeTypes.includes(type)) {
            return {
                mimeType: type,
                base64: Buffer.from(imageBuffer).toString("base64")
            };
        }
    }

    if (imagePath && fs.existsSync(imagePath)) {
        const type = mimeType || "image/jpeg";
        if (allowedMimeTypes.includes(type)) {
            return {
                mimeType: type,
                base64: fs.readFileSync(imagePath).toString("base64")
            };
        }
    }

    if (typeof imageUrl === "string" && imageUrl.trim()) {
        const trimmed = imageUrl.trim();
        if (trimmed.startsWith("data:")) {
            const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
            if (match && allowedMimeTypes.includes(match[1])) {
                return { mimeType: match[1], base64: match[2] };
            }
        }
        if (/^https?:\/\//i.test(trimmed)) {
            const res = await fetch(trimmed);
            if (res.ok) {
                const type = (res.headers.get("content-type") || "image/jpeg")
                    .split(";")[0]
                    .trim();
                if (allowedMimeTypes.includes(type)) {
                    const buf = Buffer.from(await res.arrayBuffer());
                    return { mimeType: type, base64: buf.toString("base64") };
                }
            }
        }
    }

    return null;
}

async function analyzeComplaintWithAI({
    title,
    description,
    category,
    location,
    image,
    imageUrl,
    imagePath,
    imageBuffer,
    mimeType
}) {
    const fallbackResult = buildFallbackTriage({
        title,
        description,
        category,
        location
    });

    if (!process.env.GEMINI_API_KEY) {
        console.warn("Gemini API key is missing.");
        return fallbackResult;
    }

    try {
        const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

        const prompt = `
You are an AI-powered municipal civic issue detection system.

Analyze the uploaded photograph and complaint information.

COMPLAINT DETAILS:
Title: ${title || "Not provided"}
Description: ${description || "Not provided"}
Location: ${location?.address || "Not provided"}
Suggested Category: ${category || "Not provided"}

ALLOWED CATEGORIES: ${JSON.stringify(ALLOWED_CATEGORIES)}
ALLOWED DEPARTMENTS: ${JSON.stringify(ALLOWED_DEPARTMENTS)}
ALLOWED PRIORITIES: ${JSON.stringify(ALLOWED_PRIORITIES)}

TASKS:
1. Identify the actual civic issue visible in the photograph.
2. Classify into one allowed category.
3. Recommend the appropriate municipal department.
4. Determine urgency based on visible evidence and description.
5. Provide a confidence score between 0 and 1.
6. Suggest 2 to 4 practical actions.

Return only valid JSON:
{
    "category": "Pothole",
    "department": "Department Name",
    "priority": "High",
    "confidence": 0.95,
    "priorityReason": "Explanation of priority",
    "recommendedActions": ["Inspect the affected location", "Arrange necessary repairs"]
}
`;

        const parts = [{ text: prompt }];
        const imagePayload = await resolveImageForGemini({
            image,
            imageUrl,
            imagePath,
            imageBuffer,
            mimeType
        });

        if (imagePayload) {
            parts.push({
                inlineData: {
                    mimeType: imagePayload.mimeType,
                    data: imagePayload.base64
                }
            });
        }

        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": process.env.GEMINI_API_KEY
                },
                signal: AbortSignal.timeout(30000),
                body: JSON.stringify({
                    contents: [{ role: "user", parts }],
                    generationConfig: {
                        temperature: 0.2,
                        responseMimeType: "application/json"
                    }
                })
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`Gemini API Error ${response.status}: ${errorText}`);
        }

        const data = await response.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) throw new Error("Gemini returned an empty response.");

        const parsed = JSON.parse(rawText);

        const finalCategory = ALLOWED_CATEGORIES.includes(parsed.category)
            ? parsed.category
            : fallbackResult.category;

        const finalDepartment = resolveDepartment({
            category: finalCategory,
            requestedDepartment: parsed.department
        });

        const finalPriority = ALLOWED_PRIORITIES.includes(parsed.priority)
            ? parsed.priority
            : fallbackResult.priority;

        const recommendedActions =
            Array.isArray(parsed.recommendedActions) && parsed.recommendedActions.length > 0
                ? parsed.recommendedActions.slice(0, 4).map(String)
                : fallbackResult.aiAnalysis.recommendedActions;

        const confidence =
            typeof parsed.confidence === "number" && Number.isFinite(parsed.confidence)
                ? Math.max(0, Math.min(1, parsed.confidence))
                : 0.75;

        const priorityReason =
            typeof parsed.priorityReason === "string" && parsed.priorityReason.trim()
                ? parsed.priorityReason.trim()
                : fallbackResult.aiAnalysis.priorityReason;

        return {
            category: finalCategory,
            department: finalDepartment,
            priority: finalPriority,
            aiAnalysis: {
                confidence,
                priorityReason,
                recommendedActions,
                modelUsed: model
            }
        };
    } catch (error) {
        console.error("Gemini AI Analysis Error:", error.message);
        return fallbackResult;
    }
}

module.exports = {
    ALLOWED_CATEGORIES,
    ALLOWED_PRIORITIES,
    DEPARTMENT_BY_CATEGORY,
    buildFallbackTriage,
    analyzeComplaintWithAI
};