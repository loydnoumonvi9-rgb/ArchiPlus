import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  increment,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBRVnGoQWG_LGNC42c_KUfcrq1DaMDA2A8",
  authDomain: "archiplus-2b913.firebaseapp.com",
  projectId: "archiplus-2b913",
  storageBucket: "archiplus-2b913.firebasestorage.app",
  messagingSenderId: "835749879928",
  appId: "1:835749879928:web:c6c3ce771f8cd227f60d8d"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Instance secondaire pour créer ou mettre à jour un compte archiviste sans déconnecter le Super Admin
const secondaryApp = initializeApp(firebaseConfig, "SecondaryApp");
const secondaryAuth = getAuth(secondaryApp);

// Éléments UI
const toastEl = document.getElementById("toast");
const suggestionBar = document.getElementById("archive-suggestion-bar");
const detectedFileNameEl = document.getElementById("detected-file-name");
const detectedFileDeptEl = document.getElementById("detected-file-dept");
const btnConfirmArchive = document.getElementById("btn-confirm-archive");
const btnIgnoreArchive = document.getElementById("btn-ignore-archive");

const agentInstallView = document.getElementById("agent-install-view");
const agentCompanyLabel = document.getElementById("agent-company-label");
const agentDeptLabel = document.getElementById("agent-dept-label");
const agentStatusMessage = document.getElementById("agent-status-message");
const btnActivateAgent = document.getElementById("btn-activate-agent");
const agentActivePanel = document.getElementById("agent-active-panel");
const testFilePicker = document.getElementById("test-file-picker");

const loginView = document.getElementById("login-view");
const superAdminView = document.getElementById("super-admin-view");
const archivistView = document.getElementById("archivist-view");

const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
const adminEmailBadge = document.getElementById("admin-email-badge");

const createCompanyForm = document.getElementById("create-company-form");
const addDeptBtn = document.getElementById("add-dept-btn");
const departmentsInputs = document.getElementById("departments-inputs");
const generatedLinksBox = document.getElementById("generated-links-box");
const generatedLinksContent = document.getElementById("generated-links-content");
const companiesListEl = document.getElementById("companies-list");

const editModal = document.getElementById("edit-archivist-modal");
const editArchivistForm = document.getElementById("edit-archivist-form");
const cancelEditArchivistBtn = document.getElementById("cancel-edit-archivist");

const archivistCompanyTitle = document.getElementById("archivist-company-title");
const archivistUserBadge = document.getElementById("archivist-user-badge");
const suspendedBanner = document.getElementById("suspended-banner");
const archivistActiveContent = document.getElementById("archivist-active-content");
const departmentsCardsEl = document.getElementById("departments-cards");
const resetDeptFilterBtn = document.getElementById("reset-dept-filter-btn");
const archiveSearchInput = document.getElementById("archive-search-input");
const archivesResultsEl = document.getElementById("archives-results");

let currentUser = null;
let currentUserData = null;
let unsubCompanies = null;
let unsubDepartments = null;
let unsubArchives = null;
let selectedDepartmentId = null;
let allArchives = [];
let allDepartments = [];

// Contexte Agent Département (quand ouvert via lien ?install=agent&company=...&dept=...&token=...)
const urlParams = new URLSearchParams(window.location.search);
const isAgentInstallMode = urlParams.get("install") === "agent";
const installCompanyId = urlParams.get("company") || "";
const installDeptId = urlParams.get("dept") || "";
const installToken = urlParams.get("token") || "";

let agentContext = null; // { companyId, companyName, deptId, deptName, token }
let pendingDetectedFile = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 3200);
}

function normalizeText(str = "") {
  return str
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function slugify(str = "") {
  return normalizeText(str).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function randomToken() {
  return "tok_" + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
}

function getBaseInstallUrl() {
  return window.location.origin + window.location.pathname.replace(/index\.html$/, "");
}

function buildLinkCardHtml(title, url) {
  return `
    <div class="link-box">
      <div class="link-row-top">
        <strong>${title}</strong>
        <button type="button" class="btn btn-small btn-outline copy-link-btn" data-url="${url}">Copier</button>
      </div>
      <a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>
    </div>
  `;
}

// Bouton Copier sur les liens générés
document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".copy-link-btn");
  if (!btn) return;
  const url = btn.dataset.url;
  try {
    await navigator.clipboard.writeText(url);
    showToast("Lien copié !");
  } catch {
    showToast("Sélectionnez le lien pour le copier.");
  }
});

function hideAllViews() {
  loginView.classList.add("hidden");
  superAdminView.classList.add("hidden");
  archivistView.classList.add("hidden");
  agentInstallView.classList.add("hidden");
}

function cleanupListeners() {
  if (unsubCompanies) { unsubCompanies(); unsubCompanies = null; }
  if (unsubDepartments) { unsubDepartments(); unsubDepartments = null; }
  if (unsubArchives) { unsubArchives(); unsubArchives = null; }
}

// ==================== AGENT DÉPARTEMENT (INSTALLATION + SUGGESTION ARCHIVER / IGNORER) ====================
function getLocalStorageKey() {
  return `archiplus_agent_${installCompanyId}_${installDeptId}`;
}

async function initAgentInstallFlow() {
  hideAllViews();
  agentInstallView.classList.remove("hidden");

  if (!installCompanyId || !installDeptId) {
    agentCompanyLabel.textContent = "Lien incomplet";
    agentDeptLabel.textContent = "Paramètres de société ou de département manquants.";
    btnActivateAgent.disabled = true;
    return;
  }

  try {
    const compSnap = await getDoc(doc(db, "companies", installCompanyId));
    if (!compSnap.exists()) {
      agentCompanyLabel.textContent = "Société introuvable";
      btnActivateAgent.disabled = true;
      return;
    }

    const comp = compSnap.data();
    agentCompanyLabel.textContent = "Société : " + comp.name;

    if (comp.status !== "active") {
      agentDeptLabel.textContent = "Société actuellement bloquée par l'administrateur.";
      btnActivateAgent.disabled = true;
      return;
    }

    const deptSnap = await getDoc(doc(db, "companies", installCompanyId, "departments", installDeptId));
    if (!deptSnap.exists()) {
      agentDeptLabel.textContent = "Département introuvable";
      btnActivateAgent.disabled = true;
      return;
    }

    const dept = deptSnap.data();
    agentDeptLabel.textContent = "Département : " + dept.name;

    if (dept.installToken && installToken && dept.installToken !== installToken) {
      agentStatusMessage.textContent = "Ce lien d'installation n'est plus valide.";
      btnActivateAgent.disabled = true;
      return;
    }

    const saved = localStorage.getItem(getLocalStorageKey());
    if (saved) {
      agentContext = JSON.parse(saved);
      setAgentActivatedUI();
    }
  } catch (err) {
    agentStatusMessage.textContent = "Impossible de vérifier ce lien : " + err.message;
  }
}

function setAgentActivatedUI() {
  agentStatusMessage.classList.add("hidden");
  btnActivateAgent.classList.add("hidden");
  agentActivePanel.classList.remove("hidden");
}

btnActivateAgent.addEventListener("click", async () => {
  try {
    const compSnap = await getDoc(doc(db, "companies", installCompanyId));
    const deptSnap = await getDoc(doc(db, "companies", installCompanyId, "departments", installDeptId));
    if (!compSnap.exists() || !deptSnap.exists()) return;

    agentContext = {
      companyId: installCompanyId,
      companyName: compSnap.data().name,
      deptId: installDeptId,
      deptName: deptSnap.data().name,
      token: installToken,
      activatedAt: new Date().toISOString()
    };

    localStorage.setItem(getLocalStorageKey(), JSON.stringify(agentContext));
    setAgentActivatedUI();
    showToast("Agent activé pour le département " + agentContext.deptName);
  } catch (err) {
    showToast("Erreur d'activation : " + err.message);
  }
});

// Détection d'un fichier -> affiche la suggestion en haut (sans envoi automatique)
function suggestArchiveForFile(file) {
  if (!agentContext || !file) return;
  pendingDetectedFile = file;
  detectedFileNameEl.textContent = file.name;
  detectedFileDeptEl.textContent = agentContext.deptName;
  suggestionBar.classList.remove("hidden");
}

testFilePicker.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) {
    suggestArchiveForFile(file);
  }
});

// Choix 1 : Ignorer (ne rien envoyer)
btnIgnoreArchive.addEventListener("click", () => {
  pendingDetectedFile = null;
  testFilePicker.value = "";
  suggestionBar.classList.add("hidden");
  showToast("Fichier ignoré.");
});

// Choix 2 : Archiver (envoi uniquement après confirmation explicite de l'employé)
btnConfirmArchive.addEventListener("click", async () => {
  if (!pendingDetectedFile || !agentContext) return;
  const file = pendingDetectedFile;
  btnConfirmArchive.disabled = true;

  try {
    const ext = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "fichier";
    const today = new Date().toISOString().slice(0, 10);
    const cleanBase = slugify(file.name.replace(/\.[^/.]+$/, "")) || "document";
    const generatedFileName = `${cleanBase}_${today}.${ext}`;

    await addDoc(collection(db, "archives"), {
      companyId: agentContext.companyId,
      companyName: agentContext.companyName,
      departmentId: agentContext.deptId,
      departmentName: agentContext.deptName,
      originalFileName: file.name,
      generatedFileName: generatedFileName,
      docType: ext.toUpperCase(),
      docDate: today,
      fileSizeBytes: file.size || 0,
      archivedVia: "agent_dept_prompt",
      searchTokens: normalizeText(`${file.name} ${generatedFileName} ${agentContext.deptName} ${ext} ${today}`)
        .split(/\s+/)
        .filter(Boolean),
      createdAt: serverTimestamp()
    });

    await updateDoc(doc(db, "companies", agentContext.companyId, "departments", agentContext.deptId), {
      docCount: increment(1)
    });

    pendingDetectedFile = null;
    testFilePicker.value = "";
    suggestionBar.classList.add("hidden");
    showToast(`Archivé dans ${agentContext.deptName} !`);
  } catch (err) {
    showToast("Erreur lors de l'archivage : " + err.message);
  } finally {
    btnConfirmArchive.disabled = false;
  }
});

// ==================== CONNEXION (SUPER ADMIN & ARCHIVISTE) ====================
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    loginError.textContent = "Identifiants invalides ou compte introuvable.";
  }
});

async function handleLogout() {
  cleanupListeners();
  await signOut(auth);
}
document.getElementById("logout-btn-admin").addEventListener("click", handleLogout);
document.getElementById("logout-btn-archivist").addEventListener("click", handleLogout);

onAuthStateChanged(auth, async (user) => {
  if (isAgentInstallMode) {
    initAgentInstallFlow();
    return;
  }

  cleanupListeners();
  hideAllViews();

  if (!user) {
    currentUser = null;
    currentUserData = null;
    loginView.classList.remove("hidden");
    return;
  }

  currentUser = user;
  const userSnap = await getDoc(doc(db, "users", user.uid));

  if (!userSnap.exists()) {
    loginError.textContent = "Profil utilisateur absent dans Firestore.";
    loginView.classList.remove("hidden");
    return;
  }

  currentUserData = userSnap.data();

  if (currentUserData.role === "super_admin") {
    initSuperAdmin();
  } else if (currentUserData.role === "archivist") {
    initArchivist(currentUserData.companyId);
  } else {
    loginError.textContent = "Rôle non reconnu.";
    loginView.classList.remove("hidden");
  }
});

// ==================== SUPER ADMIN ====================
function initSuperAdmin() {
  superAdminView.classList.remove("hidden");
  adminEmailBadge.textContent = "Connecté : " + currentUser.email;

  unsubCompanies = onSnapshot(collection(db, "companies"), async (snapshot) => {
    companiesListEl.innerHTML = "";
    if (snapshot.empty) {
      companiesListEl.innerHTML = `<p class="muted">Aucune société créée pour le moment.</p>`;
      return;
    }

    for (const compDoc of snapshot.docs) {
      const comp = compDoc.data();
      const companyId = compDoc.id;
      const isActive = comp.status === "active";

      const card = document.createElement("div");
      card.className = "company-item";
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong>${comp.name}</strong>
          <span class="status-pill ${isActive ? "status-active" : "status-suspended"}">
            ${isActive ? "Actif" : "Bloqué"}
          </span>
        </div>
        <p class="muted" style="margin:6px 0 0;">Archiviste : ${comp.archivistEmail || "Non défini"}</p>
        <div class="company-actions">
          <button class="btn btn-small ${isActive ? "btn-danger" : "btn-success"}" data-action="toggle-status" data-id="${companyId}" data-status="${comp.status}">
            ${isActive ? "Bloquer" : "Débloquer"}
          </button>
          <button class="btn btn-small btn-outline" data-action="edit-archivist" data-id="${companyId}" data-name="${comp.name}" data-email="${comp.archivistEmail || ""}" data-uid="${comp.archivistUid || ""}">
            Modifier archiviste
          </button>
          <button class="btn btn-small btn-secondary" data-action="show-links" data-id="${companyId}" data-name="${comp.name}">
            Liens
          </button>
        </div>
      `;
      companiesListEl.appendChild(card);
    }
  });
}

addDeptBtn.addEventListener("click", () => {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "dept-input";
  input.placeholder = "Nom du département (ex. Juridique)";
  input.required = true;
  departmentsInputs.appendChild(input);
});

createCompanyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const companyName = document.getElementById("company-name").value.trim();
  const deptNames = Array.from(document.querySelectorAll(".dept-input"))
    .map((el) => el.value.trim())
    .filter(Boolean);
  const archEmail = document.getElementById("archivist-email").value.trim();
  const archPassword = document.getElementById("archivist-password").value;

  if (!companyName || deptNames.length === 0) {
    showToast("Indiquez un nom de société et au moins un département.");
    return;
  }

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, archEmail, archPassword);
    const archUid = cred.user.uid;
    await signOut(secondaryAuth);

    const companyId = "comp_" + slugify(companyName) + "_" + Math.random().toString(36).substring(2, 6);

    await setDoc(doc(db, "users", archUid), {
      email: archEmail,
      role: "archivist",
      companyId: companyId,
      createdAt: serverTimestamp()
    });

    await setDoc(doc(db, "companies", companyId), {
      name: companyName,
      status: "active",
      archivistEmail: archEmail,
      archivistUid: archUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const baseUrl = getBaseInstallUrl();
    const archivistUrl = `${baseUrl}?role=archivist&company=${encodeURIComponent(companyId)}`;
    const linksHtml = [
      `<p><strong>Société :</strong> ${companyName}</p>`,
      buildLinkCardHtml("Lien Mère — Espace Archiviste (Boîte de réception)", archivistUrl)
    ];

    for (const deptName of deptNames) {
      const deptId = "dept_" + slugify(deptName) + "_" + Math.random().toString(36).substring(2, 5);
      const token = randomToken();

      await setDoc(doc(db, "companies", companyId, "departments", deptId), {
        name: deptName,
        slug: slugify(deptName),
        installToken: token,
        docCount: 0,
        createdAt: serverTimestamp()
      });

      const deptLink = `${baseUrl}?install=agent&company=${encodeURIComponent(companyId)}&dept=${encodeURIComponent(deptId)}&token=${encodeURIComponent(token)}`;
      linksHtml.push(buildLinkCardHtml(`Lien Département — ${deptName}`, deptLink));
    }

    generatedLinksContent.innerHTML = linksHtml.join("");
    generatedLinksBox.classList.remove("hidden");
    createCompanyForm.reset();
    departmentsInputs.innerHTML = `
      <input type="text" class="dept-input" value="Comptabilité" required />
      <input type="text" class="dept-input" value="Ressources Humaines" required />
      <input type="text" class="dept-input" value="Transport" required />
    `;
    showToast("Société créée avec succès !");
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      showToast("Erreur : cet e-mail d'archiviste est déjà utilisé.");
    } else {
      showToast("Erreur lors de la création : " + err.message);
    }
  }
});

companiesListEl.addEventListener("click", async (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const action = btn.dataset.action;
  const companyId = btn.dataset.id;

  if (action === "toggle-status") {
    const currentStatus = btn.dataset.status;
    const nextStatus = currentStatus === "active" ? "suspended" : "active";
    await updateDoc(doc(db, "companies", companyId), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });
    showToast(nextStatus === "active" ? "Société débloquée." : "Société bloquée.");
  }

  if (action === "edit-archivist") {
    document.getElementById("edit-company-id").value = companyId;
    document.getElementById("edit-old-archivist-uid").value = btn.dataset.uid || "";
    document.getElementById("edit-archivist-email").value = btn.dataset.email || "";
    document.getElementById("edit-archivist-password").value = "";
    document.getElementById("edit-archivist-company-label").textContent = "Société : " + btn.dataset.name;
    editModal.classList.remove("hidden");
  }

  if (action === "show-links") {
    const deptSnap = await getDocs(collection(db, "companies", companyId, "departments"));
    const baseUrl = getBaseInstallUrl();
    const archivistUrl = `${baseUrl}?role=archivist&company=${encodeURIComponent(companyId)}`;
    const parts = [
      `<p><strong>Société :</strong> ${btn.dataset.name}</p>`,
      buildLinkCardHtml("Lien Mère — Espace Archiviste (Boîte de réception)", archivistUrl)
    ];
    deptSnap.forEach((d) => {
      const data = d.data();
      const deptLink = `${baseUrl}?install=agent&company=${encodeURIComponent(companyId)}&dept=${encodeURIComponent(d.id)}&token=${encodeURIComponent(data.installToken || "")}`;
      parts.push(buildLinkCardHtml(`Lien Département — ${data.name}`, deptLink));
    });
    generatedLinksContent.innerHTML = parts.join("");
    generatedLinksBox.classList.remove("hidden");
    generatedLinksBox.scrollIntoView({ behavior: "smooth" });
  }
});

cancelEditArchivistBtn.addEventListener("click", () => {
  editModal.classList.add("hidden");
});

editArchivistForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const companyId = document.getElementById("edit-company-id").value;
  const oldUid = document.getElementById("edit-old-archivist-uid").value;
  const newEmail = document.getElementById("edit-archivist-email").value.trim();
  const newPassword = document.getElementById("edit-archivist-password").value;

  try {
    const qUsers = query(collection(db, "users"), where("email", "==", newEmail));
    const existing = await getDocs(qUsers);
    const conflict = existing.docs.find((d) => d.id !== oldUid);
    if (conflict) {
      showToast("Cet e-mail est déjà utilisé par un autre compte.");
      return;
    }

    let finalUid = oldUid;

    if (newPassword) {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, newEmail, newPassword);
      finalUid = cred.user.uid;
      await signOut(secondaryAuth);

      await setDoc(doc(db, "users", finalUid), {
        email: newEmail,
        role: "archivist",
        companyId: companyId,
        createdAt: serverTimestamp()
      });

      if (oldUid && oldUid !== finalUid) {
        await updateDoc(doc(db, "users", oldUid), {
          role: "disabled_archivist",
          companyId: ""
        });
      }
    } else if (oldUid) {
      await updateDoc(doc(db, "users", oldUid), {
        email: newEmail
      });
    }

    await updateDoc(doc(db, "companies", companyId), {
      archivistEmail: newEmail,
      archivistUid: finalUid,
      updatedAt: serverTimestamp()
    });

    editModal.classList.add("hidden");
    showToast("Archiviste mis à jour !");
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      showToast("Erreur : cette adresse e-mail est déjà prise dans Firebase Auth.");
    } else {
      showToast("Erreur : " + err.message);
    }
  }
});

// ==================== ARCHIVISTE (BOÎTE DE RÉCEPTION CENTRALE) ====================
async function initArchivist(companyId) {
  archivistView.classList.remove("hidden");
  archivistUserBadge.textContent = "Archiviste : " + currentUser.email;

  const compSnap = await getDoc(doc(db, "companies", companyId));
  if (!compSnap.exists()) {
    archivistCompanyTitle.textContent = "Société introuvable";
    return;
  }

  const comp = compSnap.data();
  archivistCompanyTitle.textContent = comp.name + " — Boîte d'archives";

  if (comp.status !== "active") {
    suspendedBanner.classList.remove("hidden");
    archivistActiveContent.classList.add("hidden");
    return;
  }

  suspendedBanner.classList.add("hidden");
  archivistActiveContent.classList.remove("hidden");

  unsubDepartments = onSnapshot(collection(db, "companies", companyId, "departments"), (snap) => {
    allDepartments = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDepartmentCards();
  });

  const qArchives = query(collection(db, "archives"), where("companyId", "==", companyId));
  unsubArchives = onSnapshot(qArchives, (snap) => {
    allArchives = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderArchives();
  });
}

function renderDepartmentCards() {
  departmentsCardsEl.innerHTML = "";
  if (allDepartments.length === 0) {
    departmentsCardsEl.innerHTML = `<p class="muted">Aucun département configuré.</p>`;
    return;
  }

  allDepartments.forEach((dept) => {
    const isSelected = selectedDepartmentId === dept.id;
    const card = document.createElement("div");
    card.className = `dept-card ${isSelected ? "active-filter" : ""}`;
    card.innerHTML = `
      <div><strong>${dept.name}</strong></div>
      <div class="dept-count">${dept.docCount ?? 0}</div>
      <div class="muted" style="margin:4px 0 0;">fichiers reçus</div>
    `;
    card.addEventListener("click", () => {
      selectedDepartmentId = selectedDepartmentId === dept.id ? null : dept.id;
      resetDeptFilterBtn.classList.toggle("hidden", !selectedDepartmentId);
      renderDepartmentCards();
      renderArchives();
    });
    departmentsCardsEl.appendChild(card);
  });
}

resetDeptFilterBtn.addEventListener("click", () => {
  selectedDepartmentId = null;
  resetDeptFilterBtn.classList.add("hidden");
  renderDepartmentCards();
  renderArchives();
});

archiveSearchInput.addEventListener("input", renderArchives);

function renderArchives() {
  const term = normalizeText(archiveSearchInput.value);

  const filtered = allArchives.filter((item) => {
    if (selectedDepartmentId && item.departmentId !== selectedDepartmentId) {
      return false;
    }
    if (!term) return true;

    const tokens = Array.isArray(item.searchTokens) ? item.searchTokens.join(" ") : "";
    const haystack = normalizeText([
      item.generatedFileName,
      item.originalFileName,
      item.docType,
      item.docDate,
      item.departmentName,
      item.extractedFields?.reference,
      item.extractedFields?.partyOrVehicle,
      tokens
    ].join(" "));

    return haystack.includes(term);
  });

  archivesResultsEl.innerHTML = "";
  if (filtered.length === 0) {
    archivesResultsEl.innerHTML = `<p class="muted">Aucun document trouvé.</p>`;
    return;
  }

  filtered.forEach((docItem) => {
    const row = document.createElement("div");
    row.className = "archive-row";
    row.innerHTML = `
      <strong>${docItem.generatedFileName || docItem.originalFileName || "Document"}</strong>
      <div class="muted" style="margin:4px 0 0;">
        Département : <strong>${docItem.departmentName || "-"}</strong> •
        Type : <strong>${docItem.docType || "-"}</strong> •
        Date : <strong>${docItem.docDate || "-"}</strong>
      </div>
    `;
    archivesResultsEl.appendChild(row);
  });
}
