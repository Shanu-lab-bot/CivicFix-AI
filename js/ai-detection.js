/**
 * CivicFix AI - Issue Reporting & Simulated AI Visual Triage Studio
 */

const CATEGORY_TO_DEPT = {
  "Road Damage & Potholes": "Public Works & Roads",
  "Garbage & Sanitation": "Sanitation & Solid Waste",
  "Broken Streetlights": "Electrical & Street Lighting",
  "Water Leakage": "Water Supply & Drainage",
  "Waterlogging": "Water Supply & Drainage",
  "Damaged Sidewalks & Drainage": "Urban Infrastructure & Civil"
};

const AI_URL = "http://127.0.0.1:8001";
let imageHash = null;
let uploadedImageDataUrl =
  "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&w=800&q=80";

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showDuplicateModal(duplicates) {
  return new Promise((resolve) => {
    document.getElementById("civicfixDuplicateModal")?.remove();

    const itemsHtml = duplicates
      .map(
        (d) => `
          <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);margin-bottom:8px;">
            <div style="font-size:12px;color:#38bdf8;font-weight:600;">${escapeHtml(d.id || "Existing Report")}</div>
            <div style="font-size:14px;color:#f8fafc;margin-top:2px;">${escapeHtml(d.title || "Similar civic issue")}</div>
          </div>
        `
      )
      .join("");

    const overlay = document.createElement("div");
    overlay.id = "civicfixDuplicateModal";
    overlay.style.cssText = [
      "position:fixed",
      "inset:0",
      "z-index:9999",
      "display:flex",
      "align-items:center",
      "justify-content:center",
      "padding:16px",
      "background:rgba(2,6,23,0.72)",
      "backdrop-filter:blur(6px)"
    ].join(";");

    overlay.innerHTML = `
      <div role="dialog" aria-modal="true" style="width:100%;max-width:440px;background:#0f172a;color:#e2e8f0;border:1px solid rgba(148,163,184,0.25);border-radius:16px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,0.45);font-family:inherit;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
          <span style="width:34px;height:34px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:rgba(245,158,11,0.16);color:#fbbf24;font-size:16px;">
            <i class="fa-solid fa-triangle-exclamation"></i>
          </span>
          <div>
            <h3 style="margin:0;font-size:17px;color:#f8fafc;">Possible Duplicate Report</h3>
            <p style="margin:2px 0 0;font-size:12.5px;color:#94a3b8;">Similar complaints were found nearby or by image match.</p>
          </div>
        </div>
        <div style="max-height:210px;overflow-y:auto;margin:14px 0;">
          ${itemsHtml}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px;">
          <button type="button" id="dupCancelBtn" style="padding:9px 14px;border-radius:10px;border:1px solid rgba(148,163,184,0.3);background:transparent;color:#cbd5e1;cursor:pointer;font-weight:500;">
            Review Report
          </button>
          <button type="button" id="dupConfirmBtn" style="padding:9px 16px;border-radius:10px;border:none;background:linear-gradient(135deg,#06b6d4,#2563eb);color:#fff;cursor:pointer;font-weight:600;">
            Submit Anyway
          </button>
        </div>
      </div>
    `;

    const cleanup = (decision) => {
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
      resolve(decision);
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape") cleanup(false);
    };

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) cleanup(false);
    });
    overlay.querySelector("#dupCancelBtn").addEventListener("click", () => cleanup(false));
    overlay.querySelector("#dupConfirmBtn").addEventListener("click", () => cleanup(true));
    document.addEventListener("keydown", onKeyDown);

    document.body.appendChild(overlay);
    overlay.querySelector("#dupConfirmBtn").focus();
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const user = requireAuth("citizen");
  if (user) {
    const nameEl = document.getElementById("userNameDisplay");
    const wardEl = document.getElementById("userWardDisplay");
    if (nameEl) nameEl.textContent = user.name;
    if (wardEl) wardEl.textContent = `Citizen • ${user.ward || "Smart Ward"}`;
  }

  const sidebar = document.getElementById("sidebar");
  const sidebarToggle = document.getElementById("sidebarToggle");
  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener("click", () => sidebar.classList.toggle("open"));
  }

  const imageInput = document.getElementById("issueImageInput");
  const dropZone = document.getElementById("uploadDropZone");
  const previewContainer = document.getElementById("aiPreviewContainer");
  const previewImg = document.getElementById("uploadedPreviewImg");
  const scanLine = document.getElementById("aiScanLine");
  const scanStatusBadge = document.getElementById("aiScanStatus");
  const aiResultCard = document.getElementById("aiResultCard");
  const predictedCategoryEl = document.getElementById("predictedCategoryText");
  const predictedDeptEl = document.getElementById("predictedDeptText");
  const categorySelect = document.getElementById("issueCategory");
  const titleInput = document.getElementById("issueTitle");

  dropZone.addEventListener("click", () => imageInput.click());

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.style.borderColor = "var(--accent-cyan)";
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.style.borderColor = "var(--glass-border)";
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.style.borderColor = "var(--glass-border)";
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImageFile(e.dataTransfer.files[0]);
    }
  });

  imageInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      handleImageFile(e.target.files[0]);
    }
  });

  document.querySelectorAll(".sample-img-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sampleUrl = btn.dataset.url;
      uploadedImageDataUrl = sampleUrl;
      runAIScan(sampleUrl);
    });
  });

  function handleImageFile(file) {
    if (!file.type.startsWith("image/")) {
      showReportAlert("Please upload a valid JPG, PNG, or WebP image file.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      uploadedImageDataUrl = event.target.result;
      runAIScan(uploadedImageDataUrl);
    };
    reader.readAsDataURL(file);
  }

  async function imageSrcToBlob(imageSrc) {
    if (imageSrc.startsWith("data:") || imageSrc.startsWith("blob:")) {
      const res = await fetch(imageSrc);
      if (!res.ok) throw new Error(`Image load failed: ${res.status}`);
      return res.blob();
    }

    try {
      const res = await fetch(imageSrc, { mode: "cors" });
      if (res.ok) return res.blob();
    } catch {
      // Fallback to canvas below if external host blocks CORS
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("Sample image failed to load"));
      img.src = imageSrc;
    });

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || 640;
    canvas.height = img.naturalHeight || 480;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not convert image to blob"));
      }, "image/jpeg", 0.9);
    });
  }

  let scanId = 0;
  async function runAIScan(imageSrc) {
    const id = ++scanId;
    imageHash = null;
    previewContainer.style.display = "block";
    previewImg.src = imageSrc;
    aiResultCard.style.display = "none";
    scanLine.classList.add("scanning");
    scanStatusBadge.textContent = "Analysing photo...";

    try {
      const blob = await imageSrcToBlob(imageSrc);
      const body = new FormData();
      body.append("file", blob, "photo.jpg");

      const res = await fetch(`${AI_URL}/classify`, { method: "POST", body });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}${errText ? `: ${errText}` : ""}`);
      }

      const result = await res.json();
      if (id !== scanId) return;

      imageHash = result.imageHash || null;
      const confidence = typeof result.confidence === "number" ? result.confidence : 0;
      const percent = Math.round(confidence * 100);

      if (result.category) {
        categorySelect.value = result.category;
        predictedCategoryEl.textContent = `${result.category} (${percent}% confidence)`;
        predictedDeptEl.textContent =
          CATEGORY_TO_DEPT[result.category] || "Municipal General Services";
      } else {
        predictedCategoryEl.textContent = "Not sure. Please choose the category yourself.";
        predictedDeptEl.textContent = "Depends on your choice";
      }

      scanStatusBadge.textContent = "Analysis done";
      aiResultCard.style.display = "block";
    } catch (err) {
      console.error("AI classify error:", err);
      if (id === scanId) {
        scanStatusBadge.textContent = `AI error: ${err.message || "Failed to fetch"}`;
      }
    } finally {
      if (id === scanId) scanLine.classList.remove("scanning");
    }
  }

  document.getElementById("confirmCategoryBtn").addEventListener("click", () => {
    showReportAlert("Suggested category confirmed and locked into the report form.", "success");
  });

  const reportForm = document.getElementById("reportIssueForm");
  reportForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const title = titleInput.value.trim();
    const category = categorySelect.value;
    const location = document.getElementById("issueLocation").value.trim();
    const description = document.getElementById("issueDescription").value.trim();

    if (!title || !location || !description) {
      showReportAlert("Please complete all required fields before submitting.", "error");
      return;
    }

    const submitBtn = reportForm.querySelector('[type="submit"]');
    submitBtn.disabled = true;
    let analysis = null;

    try {
      const existing = (JSON.parse(localStorage.getItem("civicfix_complaints")) || []).map(
        ({ image, timeline, ...rest }) => rest
      );
      const res = await fetch(`${AI_URL}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          complaint: {
            title,
            description,
            category,
            location,
            imageHash,
            ...(typeof pickedLocation !== "undefined" && pickedLocation ? pickedLocation : {})
          },
          existing
        })
      });
      if (res.ok) analysis = await res.json();
    } catch {
      // service off: save the complaint without a priority score
    }

    if (analysis?.duplicates?.length) {
      const proceed = await showDuplicateModal(analysis.duplicates);
      if (!proceed) {
        submitBtn.disabled = false;
        return;
      }
    }

    const complaints = JSON.parse(localStorage.getItem("civicfix_complaints")) || [];
    const nextNumber = 101 + complaints.length;
    const newId = `CF-2026-${nextNumber}`;
    const today = new Date().toISOString().split("T")[0];
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const newComplaint = {
      id: newId,
      title,
      category,
      department: CATEGORY_TO_DEPT[category] || "Municipal General Services",
      location,
      ...(typeof pickedLocation !== "undefined" && pickedLocation ? pickedLocation : {}),
      description,
      status: "Pending",
      date: today,
      citizenName: user ? user.name : "Citizen User",
      citizenEmail: user ? user.email : "citizen@civicfix.ai",
      image: uploadedImageDataUrl,
      imageHash,
      priority: analysis?.priority,
      possibleDuplicateOf: analysis?.duplicates?.map((d) => d.id) || [],
      timeline: [
        {
          stage: "Submitted",
          date: `${today}, ${nowTime}`,
          note: "Complaint submitted via CivicFix AI Reporting Studio."
        }
      ]
    };

    complaints.unshift(newComplaint);
    localStorage.setItem("civicfix_complaints", JSON.stringify(complaints));

    showReportAlert(
      `Complaint ${newId} submitted successfully! Redirecting to live tracker...`,
      "success"
    );

    setTimeout(() => {
      window.location.href = `track-complaint.html?id=${encodeURIComponent(newId)}`;
    }, 1200);
  });
});

function showReportAlert(message, type) {
  const alertBox = document.getElementById("reportAlert");
  alertBox.className = `alert-box ${type === "error" ? "alert-error" : "alert-success"} show`;
  alertBox.innerHTML = `<i class="fa-solid ${
    type === "error" ? "fa-circle-exclamation" : "fa-circle-check"
  }"></i> ${message}`;
}