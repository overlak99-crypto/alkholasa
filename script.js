import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, collection, getDocs, getDoc, deleteDoc, doc, setDoc, query, where, orderBy, limit, getCountFromServer, onSnapshot, increment } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, updateProfile, sendEmailVerification, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyDZAkAzFsmwPYgTBefkr6Cdz5ZZBrEHwWo",
  authDomain: "alkholasa-60003.firebaseapp.com",
  projectId: "alkholasa-60003",
  storageBucket: "alkholasa-60003.firebasestorage.app",
  messagingSenderId: "809389270420",
  appId: "1:809389270420:web:cf94dbed51d932b50edb81",
  measurementId: "G-RHPV6M0L20"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let currentUser = null;
let currentTrack = 'انتظام';
let currentSubjectId = null;
let currentLectureId = null;
let activeQuiz = null;
let studentName = '';
let builderQuestions = [];
let currentMediaData = null;

let subjects = [];
let lectures = [];
let quizzes = [];
let lecturesCount = null;

// ===== تخزين مؤقت لتقليل القراءات من Firestore =====
const CACHE_TTL = 10 * 60 * 1000; // 10 دقايق

function cacheGet(key) {
    try {
        const raw = localStorage.getItem('kh_cache_' + key);
        if (!raw) return null;
        const obj = JSON.parse(raw);
        if (Date.now() - obj.t > CACHE_TTL) return null;
        return obj.d;
    } catch (e) {
        return null;
    }
}

function cacheStale(key) {
    try {
        const o = JSON.parse(localStorage.getItem('kh_cache_' + key));
        return o ? o.d : null;
    } catch (e) {
        return null;
    }
}

function cacheSet(key, data) {
    try {
        localStorage.setItem('kh_cache_' + key, JSON.stringify({ t: Date.now(), d: data }));
    } catch (e) {}
}

function cacheClear() {
    try {
        Object.keys(localStorage).forEach(function(k) {
            if (k.indexOf('kh_cache_') === 0) localStorage.removeItem(k);
        });
    } catch (e) {}
}

async function loadSubjects(force) {
    if (!force) {
        const c = cacheGet('subjects');
        if (c) { subjects = c; return; }
    }
    try {
        const snap = await getDocs(collection(db, "subjects"));
        subjects = [];
        snap.forEach(function(d) { subjects.push({ id: d.id, ...d.data() }); });
        cacheSet('subjects', subjects);
    } catch (e) {
        console.error("Subjects error:", e);
        const st = cacheStale('subjects');
        if (st) subjects = st;
    }
}

async function loadLectureCount(force) {
    if (!force) {
        const c = cacheGet('lecCount');
        if (c !== null) { lecturesCount = c; return; }
    }
    // 1) قراءة واحدة من وثيقة الإحصائيات (الأرخص والأضمن)
    try {
        const m = await getDoc(doc(db, "meta", "stats"));
        if (m.exists() && typeof m.data().lectures === 'number') {
            lecturesCount = m.data().lectures;
            cacheSet('lecCount', lecturesCount);
            return;
        }
    } catch (e) {
        console.error("Stats doc error:", e);
    }
    // 2) لو مفيش وثيقة: نعد من السيرفر
    try {
        const r = await getCountFromServer(collection(db, "lectures"));
        lecturesCount = r.data().count;
        cacheSet('lecCount', lecturesCount);
    } catch (e) {
        console.error("Count error:", e);
        const st = cacheStale('lecCount');
        if (st !== null) lecturesCount = st;
    }
}

// الأدمن فقط: تحديث رقم المحاضرات في وثيقة الإحصائيات
async function syncLectureCount(delta) {
    if (!currentUser || !currentUser.isAdmin) return;
    let n = null;
    try {
        const r = await getCountFromServer(collection(db, "lectures"));
        n = r.data().count;
    } catch (e) {
        if (typeof lecturesCount === 'number' && typeof delta === 'number') n = Math.max(0, lecturesCount + delta);
    }
    if (n === null) return;
    try {
        await setDoc(doc(db, "meta", "stats"), { lectures: n, updatedAt: Date.now() });
    } catch (e) {
        console.error("Sync count error:", e);
    }
}

async function loadLecturesOf(subjectId, force) {
    const key = 'lec_' + subjectId;
    if (!force) {
        const c = cacheGet(key);
        if (c) { lectures = c; return; }
    }
    const q = query(collection(db, "lectures"), where("subjectId", "==", String(subjectId)));
    const snap = await getDocs(q);
    lectures = [];
    snap.forEach(function(d) { lectures.push({ id: d.id, ...d.data() }); });
    cacheSet(key, lectures);
}

async function loadQuizzes(force) {
    if (!force) {
        const c = cacheGet('quizzes');
        if (c) { quizzes = c; return; }
    }
    const snap = await getDocs(collection(db, "quizzes"));
    quizzes = [];
    snap.forEach(function(d) { quizzes.push({ id: d.id, ...d.data() }); });
    cacheSet('quizzes', quizzes);
}

async function loadDataFromCloud(force) {
    try {
        await loadSubjects(force);
        await loadLectureCount(force);
    } catch (e) {
        console.error("Cloud sync error:", e);
    }
}

window.addEventListener('DOMContentLoaded', () => {
    loadDataFromCloud().then(() => {
        updateStats();
        if (document.getElementById('antizam') && document.getElementById('antizam').classList.contains('active')) renderSubjects('انتظام');
        if (document.getElementById('antisab') && document.getElementById('antisab').classList.contains('active')) renderSubjects('انتساب');
    });
});

window.addEventListener('scroll', () => {
    const btn = document.getElementById('back-to-top');
    if (btn) btn.style.display = window.scrollY > 300 ? 'flex' : 'none';
});

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ===== مساعدات: بحث عربي + تقدم المذاكرة =====
function normAr(t) {
    return String(t || '').toLowerCase()
        .replace(/[\u064B-\u0652\u0640]/g, '')
        .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
}
function matchSearch(text, inputId) {
    const el = document.getElementById(inputId);
    const q = el ? normAr(el.value) : '';
    return !q || normAr(text).indexOf(q) !== -1;
}

function studiedKey() { return 'kh_studied_' + (currentUser ? currentUser.uid : ''); }
function getStudied() {
    try { return JSON.parse(localStorage.getItem(studiedKey()) || '[]'); } catch (e) { return []; }
}
function isStudied(id) { return getStudied().indexOf(String(id)) !== -1; }
function toggleStudied(id) {
    id = String(id);
    let list = getStudied();
    if (list.indexOf(id) !== -1) list = list.filter(function(x) { return x !== id; });
    else list.push(id);
    try { localStorage.setItem(studiedKey(), JSON.stringify(list)); } catch (e) {}
    const btn = document.getElementById('studied-btn');
    if (btn) {
        const on = isStudied(id);
        btn.classList.toggle('on', on);
        btn.innerText = on ? '✅ تمت مذاكرتها' : 'علّم كمتذاكرة ✓';
    }
    checkBadges();
    renderStudyProgress();
}

function updateStats() {
    loadHome();
    if (isAdminNow()) loadAdminCount();
    const subCountEl = document.getElementById('stat-subjects-count');
    const lecCountEl = document.getElementById('stat-lectures-count');
    if (subCountEl) subCountEl.innerText = subjects.length;
    if (lecCountEl) lecCountEl.innerText = (lecturesCount === null ? '—' : lecturesCount);
    renderStudyProgress();
}

const PAGE_DEPTH = { home: 0, 'subject-detail': 2, 'lecture-detail': 3, 'quiz-solve': 2 };
let lastPageId = 'home';

function showPage(pageId) {
    if (!currentUser) {
        openAuthModal();
        return;
    }
    if (currentUser.isStoryEditor) { if ($('stories-app').style.display !== 'block') openStories(); return; }
    if (pageId !== 'quiz-solve') stopQuizTimer();
    if (siteDisabled && !currentUser.isAdmin) return;
    if (pageId === 'summarymaker' && !currentUser.isAdmin) return;
    
    document.querySelectorAll('.page').forEach(p => {
        p.style.display = 'none';
        p.classList.remove('active');
    });
    
    const page = document.getElementById(pageId);
    if (page) {
        page.style.display = 'block';
        page.classList.add('active');
        const dp = function(id) { return id in PAGE_DEPTH ? PAGE_DEPTH[id] : 1; };
        const back = dp(pageId) < dp(lastPageId);
        page.classList.toggle('slide-b', back);
        lastPageId = pageId;
    }
    
    document.querySelectorAll('.nav-btn').forEach(b => {
        b.classList.remove('active');
        const oc = b.getAttribute('onclick') || '';
        if (oc.indexOf("showPage('" + pageId + "')") !== -1) b.classList.add('active');
    });

    document.body.dataset.page = pageId;
    const bnP = (pageId === 'subject-detail' || pageId === 'lecture-detail') ? (currentTrack === 'انتساب' ? 'antisab' : 'antizam') : pageId;
    document.querySelectorAll('#bottom-nav button').forEach(function(b) { b.classList.toggle('on', b.dataset.p === bnP); });
    if (pageId === 'summarymaker') smOpen();
    if (pageId === 'studyplan') spOpen();
    if (pageId === 'chat') chatEnter(); else chatStop();
    if (pageId === 'home') refreshHomeExtras();
    if (pageId === 'antizam') {
        renderSubjects('انتظام');
    } else if (pageId === 'antisab') {
        renderSubjects('انتساب');
    } else if (pageId === 'quizzes') {
        const grid = document.getElementById('quizzes-grid');
        if (grid && quizzes.length === 0) {
            grid.innerHTML = '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:2rem;">جاري التحميل...</p>';
        }
        loadQuizzes().then(renderQuizzes).catch(function(e) {
            console.error("Quizzes load error:", e);
            renderQuizzes();
        });
    } else if (pageId === 'pastexams') {
        renderSubjects('امتحانات');
    } else if (pageId === 'account') {
        renderAccount();
    } else if (pageId === 'mytools') {
        renderTools();
    } else if (pageId === 'home') {
        updateStats();
    }
    window.scrollTo({ top: 0 });
}

function toggleTheme() {
    const html = document.documentElement;
    const themeIcon = document.getElementById('theme-icon');
    if (html.getAttribute('data-theme') === 'dark') {
        html.setAttribute('data-theme', 'light');
        if (themeIcon) themeIcon.className = 'fa-solid fa-sun';
    } else {
        html.setAttribute('data-theme', 'dark');
        if (themeIcon) themeIcon.className = 'fa-solid fa-moon';
    }
}

// ==========================================================
//  الحسابات (Firebase Authentication)
// ==========================================================
const ADMIN_EMAILS = ['admin@alkholasa.com'];
// حساب/حسابات كاتب القصص: بتدخل على قسم القصص بس وتقدر تضيف وتعدل فيه (لازم نفس الإيميل يتحط في قواعد Firestore)
const STORY_EDITORS = ['stories@alkholasa.com'];
function isStoryEditor() { return !!(currentUser && currentUser.isStoryEditor); }
function canEditStories() { return !!(currentUser && (currentUser.isAdmin || currentUser.isStoryEditor)); }
let authMode = 'login';
let authBusy = false;
let firstAuthCheck = true;

function setAuthMode(mode) {
    authMode = mode;
    const signup = mode === 'signup';
    document.getElementById('auth-name-group').style.display = signup ? 'block' : 'none';
    document.getElementById('auth-confirm-group').style.display = signup ? 'block' : 'none';
    document.getElementById('auth-forgot').style.display = signup ? 'none' : 'inline-block';
    document.getElementById('tab-login').classList.toggle('active', !signup);
    document.getElementById('tab-signup').classList.toggle('active', signup);
    document.getElementById('auth-submit').innerText = signup ? 'إنشاء الحساب' : 'دخول للمنصة';
    document.getElementById('auth-sub').innerText = signup ? 'أنشئ حسابك للدخول إلى المنصة' : 'يرجى تسجيل الدخول للمتابعة إلى المنصة';
    setAuthMsg('', false);
}

function setAuthMsg(text, good) {
    const el = document.getElementById('auth-error');
    if (!el) return;
    el.innerText = text;
    el.classList.toggle('good', !!good);
}

function authErrorText(e) {
    const map = {
        'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة.',
        'auth/user-not-found': 'لا يوجد حساب بهذا البريد.',
        'auth/wrong-password': 'كلمة المرور غير صحيحة.',
        'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة. اتأكد من الحروف (كبير/صغير) وإن مفيش مسافة، أو اعمل حساب جديد لو لسه ما سجلتش.',
        'auth/email-already-in-use': 'هذا البريد مسجل بالفعل، سجّل الدخول بدلاً من ذلك.',
        'auth/weak-password': 'كلمة المرور ضعيفة، اكتب 6 أحرف أو أرقام على الأقل.',
        'auth/too-many-requests': 'محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.',
        'auth/network-request-failed': 'مشكلة في الاتصال بالإنترنت.',
        'auth/operation-not-allowed': 'تسجيل الدخول بالبريد غير مفعّل في Firebase. فعّل Email/Password من لوحة Firebase.',
        'auth/missing-password': 'اكتب كلمة المرور.',
        'auth/requires-recent-login': 'من فضلك سجّل خروج وادخل تاني وبعدين غيّر كلمة المرور.'
    };
    return map[e && e.code] || ('حدث خطأ: ' + (e && e.message ? e.message : 'غير معروف'));
}

async function handleAuth() {
    if (authBusy) return;
    const email = document.getElementById('auth-email').value.trim().replace(/\s+/g, '').toLowerCase();
    const pass = document.getElementById('auth-pass').value;
    const signup = authMode === 'signup';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setAuthMsg('اكتب بريد إلكتروني صحيح.', false); return; }
    if (!pass) { setAuthMsg('اكتب كلمة المرور.', false); return; }

    let name = '';
    if (signup) {
        name = document.getElementById('auth-name').value.trim().replace(/\s+/g, ' ');
        if (name.length < 3) { setAuthMsg('اكتب اسمك (3 أحرف على الأقل).', false); return; }
        if (pass.length < 6) { setAuthMsg('كلمة المرور لازم تكون 6 أحرف أو أرقام على الأقل.', false); return; }
        if (pass !== document.getElementById('auth-pass2').value) { setAuthMsg('كلمتا المرور غير متطابقتين.', false); return; }
    }

    authBusy = true;
    const btn = document.getElementById('auth-submit');
    btn.disabled = true;
    setAuthMsg('جاري التحقق...', true);

    try {
        let cred;
        if (signup) {
            pendingName = name;
            cred = await createUserWithEmailAndPassword(auth, email, pass.trim());
            await updateProfile(cred.user, { displayName: name });
        } else {
            try {
                cred = await signInWithEmailAndPassword(auth, email, pass);
            } catch (e1) {
                // كيبورد الموبايل ساعات بيزود مسافة في آخر الباسورد
                if ((e1.code === 'auth/invalid-credential' || e1.code === 'auth/wrong-password') && pass !== pass.trim()) {
                    cred = await signInWithEmailAndPassword(auth, email, pass.trim());
                } else { throw e1; }
            }
        }
        if (needsVerify(cred.user)) {
            closeModal('auth-modal');
            showVerifyModal(cred.user.email);
            document.getElementById('auth-pass').value = '';
            document.getElementById('auth-pass2').value = '';
            btn.disabled = false;
            authBusy = false;
            return;
        }
        applyUser(cred.user, name);
        closeModal('auth-modal');
        setAuthMsg('', false);
        document.getElementById('auth-pass').value = '';
        document.getElementById('auth-pass2').value = '';
        if (currentUser.isStoryEditor) {
            openStories();
            stGo('list', 'seera');
        } else {
            initProfile();
            showPage('home');
            showVerse(true);
        }
    } catch (e) {
        setAuthMsg(authErrorText(e), false);
    }
    pendingName = '';
    btn.disabled = false;
    authBusy = false;
}

async function resetPassword() {
    const email = document.getElementById('auth-email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setAuthMsg('اكتب بريدك في خانة البريد أولاً ثم اضغط "نسيت كلمة المرور".', false); return; }
    try {
        await sendPasswordResetEmail(auth, email);
        setAuthMsg('تم إرسال رابط تغيير كلمة المرور إلى بريدك (راجع الـ Spam كمان).', true);
    } catch (e) {
        setAuthMsg(authErrorText(e), false);
    }
}

function applyUser(user, nameOverride) {
    const email = user.email || '';
    currentUser = {
        uid: user.uid,
        email: email,
        name: nameOverride || pendingName || user.displayName || email.split('@')[0],
        isAdmin: ADMIN_EMAILS.indexOf(email.toLowerCase()) !== -1,
        isStoryEditor: STORY_EDITORS.indexOf(email.toLowerCase()) !== -1
    };
    updateUIForAuth();
}

onAuthStateChanged(auth, function(user) {
    if (user && needsVerify(user)) {
        currentUser = null;
        updateUIForAuth();
        closeModal('auth-modal');
        showVerifyModal(user.email);
        firstAuthCheck = false;
        return;
    }
    if (user) {
        $('verify-modal').style.display = 'none';
        closeModal('auth-modal');
        applyUser(user);
        if (currentUser.isStoryEditor) {
            openStories();
            stGo('list', 'seera');
            firstAuthCheck = false;
            return;
        }
        if (!authBusy) initProfile();
        if (firstAuthCheck) {
            showPage('home');
            if (!authBusy) showVerse(false);
        }
    } else {
        currentUser = null;
        profile = null;
        closeStories();
        stopQuran();
        updateUIForAuth();
        openAuthModal();
    }
    firstAuthCheck = false;
});

function updateUIForAuth() {
    const authBtnText = document.getElementById('auth-btn-text');
    const authBtn = document.getElementById('auth-btn');
    const userDisplay = document.getElementById('user-display');
    const adminControls = document.querySelectorAll('.admin-only');
    const adminNoticeControl = document.getElementById('admin-notice-control');
    const palFab = document.getElementById('pal-fab');
    if (palFab) palFab.style.display = currentUser ? 'flex' : 'none';
    document.body.classList.toggle('has-bnav', !!(currentUser && !currentUser.isStoryEditor));
    applySiteLock();

    if (currentUser) {
        if (authBtnText) authBtnText.innerText = 'خروج';
        if (authBtn) authBtn.onclick = logout;
        if (userDisplay) {
            userDisplay.innerText = currentUser.isAdmin ? '👑 أدمن' : '🎓 ' + currentUser.name;
            userDisplay.style.display = 'inline';
            userDisplay.onclick = function() { showPage('account'); };
        }
        adminControls.forEach(el => el.style.display = currentUser.isAdmin ? 'flex' : 'none');
        if (adminNoticeControl) adminNoticeControl.style.display = currentUser.isAdmin ? 'block' : 'none';
        pomoShow(true);
    } else {
        pomoShow(false);
        if (authBtnText) authBtnText.innerText = 'تسجيل الدخول';
        if (authBtn) authBtn.onclick = openAuthModal;
        if (userDisplay) userDisplay.style.display = 'none';
        adminControls.forEach(el => el.style.display = 'none');
        if (adminNoticeControl) adminNoticeControl.style.display = 'none';
    }
    renderStudyProgress();
}

// ==========================================================
//  آية قبل المذاكرة
// ==========================================================
const VERSES = [
    { t: 'وَقُل رَّبِّ زِدْنِي عِلْمًا', r: 'سورة طه - الآية 114' },
    { t: 'يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ ۚ وَاللَّهُ بِمَا تَعْمَلُونَ خَبِيرٌ', r: 'سورة المجادلة - الآية 11' },
    { t: 'رَبِّ اشْرَحْ لِي صَدْرِي وَيَسِّرْ لِي أَمْرِي', r: 'سورة طه - الآيتان 25 و 26' },
    { t: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا إِنَّ مَعَ الْعُسْرِ يُسْرًا', r: 'سورة الشرح - الآيتان 5 و 6' },
    { t: 'اقْرَأْ بِاسْمِ رَبِّكَ الَّذِي خَلَقَ', r: 'سورة العلق - الآية 1' },
    { t: 'وَأَن لَّيْسَ لِلْإِنسَانِ إِلَّا مَا سَعَىٰ', r: 'سورة النجم - الآية 39' },
    { t: 'وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ ۚ إِنَّ اللَّهَ بَالِغُ أَمْرِهِ', r: 'سورة الطلاق - الآية 3' },
    { t: 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا', r: 'سورة البقرة - الآية 286' },
    { t: 'وَقُلِ اعْمَلُوا فَسَيَرَى اللَّهُ عَمَلَكُمْ وَرَسُولُهُ وَالْمُؤْمِنُونَ', r: 'سورة التوبة - الآية 105' },
    { t: 'إِنَّمَا يَخْشَى اللَّهَ مِنْ عِبَادِهِ الْعُلَمَاءُ', r: 'سورة فاطر - الآية 28' }
];

function todayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

function showVerse(force) {
    if (!currentUser) return;
    try {
        if (!force && localStorage.getItem('kh_verse_day') === todayKey()) return;
        localStorage.setItem('kh_verse_day', todayKey());
    } catch (e) {}
    const v = VERSES[Math.floor(Math.random() * VERSES.length)];
    const t = document.getElementById('verse-text');
    const r = document.getElementById('verse-ref');
    if (t) t.innerText = '﴿ ' + v.t + ' ﴾';
    if (r) r.innerText = v.r;
    const m = document.getElementById('verse-modal');
    if (m) m.style.display = 'flex';
}

function closeVerse() {
    const m = document.getElementById('verse-modal');
    if (m) m.style.display = 'none';
    offerQuran();
}

// ==========================================================
//  مؤقت المذاكرة (25 دقيقة مذاكرة / 5 دقائق راحة)
// ==========================================================
const POMO_STUDY = 25 * 60 * 1000;
const POMO_BREAK = 5 * 60 * 1000;
let pomo = { mode: 'study', endAt: null, left: POMO_STUDY };
let pomoTimer = null;
let audioCtx = null;

try {
    const sv = JSON.parse(localStorage.getItem('kh_pomo') || 'null');
    if (sv && (sv.mode === 'study' || sv.mode === 'break')) pomo = sv;
} catch (e) {}

function pomoSave() {
    try { localStorage.setItem('kh_pomo', JSON.stringify(pomo)); } catch (e) {}
}

function pomoTotal() { return pomo.mode === 'study' ? POMO_STUDY : POMO_BREAK; }

function pomoRemaining() {
    return pomo.endAt ? Math.max(0, pomo.endAt - Date.now()) : pomo.left;
}

function fmt(ms) {
    const sec = Math.ceil(ms / 1000);
    const m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function pomoRender() {
    const rem = pomoRemaining();
    const isBreak = pomo.mode === 'break';
    const set = function(id, fn) { const el = document.getElementById(id); if (el) fn(el); };
    set('pomo-time', function(el) { el.innerText = fmt(rem); });
    set('pomo-mini', function(el) { el.innerText = fmt(rem); });
    set('pomo-mode', function(el) {
        el.innerText = isBreak ? 'وقت الراحة ☕' : 'وقت المذاكرة 📚';
        el.classList.toggle('break', isBreak);
    });
    set('pomo-fab', function(el) { el.classList.toggle('break', isBreak); });
    set('pomo-bar-fill', function(el) {
        el.style.width = (100 - (rem / pomoTotal()) * 100) + '%';
        el.classList.toggle('break', isBreak);
    });
    set('pomo-start', function(el) { el.innerText = pomo.endAt ? 'إيقاف مؤقت' : 'ابدأ'; });
    if (pomo.endAt) document.title = fmt(rem) + (isBreak ? ' راحة' : ' مذاكرة') + ' | الخلاصة';
    else document.title = 'الخلاصة | Top Notes - كلية التجارة';
}

function pomoBeep() {
    try {
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        [0, 0.35, 0.7].forEach(function(delay) {
            const o = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            o.type = 'sine';
            o.frequency.value = 880;
            o.connect(g); g.connect(audioCtx.destination);
            const t0 = audioCtx.currentTime + delay;
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
            o.start(t0); o.stop(t0 + 0.32);
        });
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
}

function pomoToast(msg) {
    const el = document.getElementById('pomo-toast');
    if (!el) return;
    el.innerText = msg;
    el.classList.add('show');
    setTimeout(function() { el.classList.remove('show'); }, 6000);
}

function pomoTick() {
    if (!pomo.endAt) return;
    if (Date.now() >= pomo.endAt) {
        // انتهت الفترة: صوت وتنبيه وبدء الفترة التالية تلقائياً
        const wasStudy = pomo.mode === 'study';
        pomo.mode = wasStudy ? 'break' : 'study';
        pomo.endAt = Date.now() + pomoTotal();
        pomoSave();
        pomoBeep();
        pomoToast(wasStudy ? 'خلصت 25 دقيقة مذاكرة 👏 خد راحة 5 دقائق' : 'الراحة خلصت 💪 يلا نكمل مذاكرة');
    }
    pomoRender();
}

function pomoStartLoop() {
    if (pomoTimer) clearInterval(pomoTimer);
    pomoTimer = setInterval(pomoTick, 500);
}

function pomoToggle() {
    if (pomo.endAt) {
        pomo.left = pomoRemaining();
        pomo.endAt = null;
        if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; }
    } else {
        // الضغطة دي بتفتح الصوت في المتصفح
        try {
            audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
            if (audioCtx.state === 'suspended') audioCtx.resume();
        } catch (e) {}
        pomo.endAt = Date.now() + pomo.left;
        pomoStartLoop();
    }
    pomoSave();
    pomoRender();
}

function pomoReset() {
    pomo = { mode: 'study', endAt: null, left: POMO_STUDY };
    if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; }
    pomoSave();
    pomoRender();
}

function pomoSkip() {
    const running = !!pomo.endAt;
    pomo.mode = pomo.mode === 'study' ? 'break' : 'study';
    pomo.left = pomoTotal();
    pomo.endAt = running ? Date.now() + pomo.left : null;
    pomoSave();
    pomoRender();
}

function pomoPanel() {
    const el = document.getElementById('pomo');
    if (el) el.classList.toggle('open');
}

function pomoShow(on) {
    const el = document.getElementById('pomo');
    if (!el) return;
    el.classList.toggle('on', !!on);
    if (!on) {
        el.classList.remove('open');
        pomoReset();
        return;
    }
    pomoRender();
    if (pomo.endAt) pomoStartLoop();
}

async function logout() {
    stopQuizTimer();
    try { await signOut(auth); } catch (e) { console.error(e); }
    try { localStorage.removeItem('kholasa_currentUser'); } catch (e) {}
}

function timeAgo(timestamp) {
    const ts = Number(timestamp);
    if (isNaN(ts)) return 'منذ فترة';
    const seconds = Math.floor((new Date() - ts) / 1000);
    if (seconds < 60) return 'منذ ثوانٍ قليلة';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return 'منذ ' + minutes + ' دقيقة';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return 'منذ ' + hours + ' ساعة';
    const days = Math.floor(hours / 24);
    return 'منذ ' + days + ' يوم';
}

// زرار "تحديث الموقع الآن": بيمسح التخزين المؤقت ويجيب أحدث بيانات
async function triggerUpdateProcess() {
    const banner = document.getElementById('update-progress-banner');
    const fill = document.getElementById('progress-bar-fill');
    if (banner) banner.style.display = 'block';
    if (fill) fill.style.width = '30%';

    cacheClear();
    await syncLectureCount();
    await rebuildIndex();
    await loadDataFromCloud(true);
    loadHome(true);
    updateStats();

    try {
        const activePage = document.querySelector('.page.active');
        if (activePage) {
            if (activePage.id === 'subject-detail' && currentSubjectId) {
                await loadLecturesOf(currentSubjectId, true);
                renderLectures();
            } else if (activePage.id === 'quizzes') {
                await loadQuizzes(true);
                renderQuizzes();
            } else if (activePage.id === 'antizam') {
                renderSubjects('انتظام');
            } else if (activePage.id === 'antisab') {
                renderSubjects('انتساب');
            } else if (activePage.id === 'pastexams') {
                renderSubjects('امتحانات');
            }
        }
    } catch (e) {
        console.error("Update error:", e);
    }

    if (fill) fill.style.width = '100%';
    setTimeout(function() {
        if (banner) banner.style.display = 'none';
        if (fill) fill.style.width = '0%';
    }, 800);
}

const TRACK_IDS = { 'انتظام': ['antizam-grid', 'search-antizam', 'antizam'], 'انتساب': ['antisab-grid', 'search-antisab', 'antisab'], 'امتحانات': ['pastexams-grid', 'search-pastexams', 'pastexams'] };

const SUBJ_ICONS = [['محاسب', '📊'], ['ادار', '🏛️'], ['قانون', '⚖️'], ['رياض', '🧮'], ['احصاء', '📉'], ['سياس', '🌍'], ['انجليز', '💬'], ['لغه', '💬'], ['اقتصاد', '📈'], ['تسويق', '📣'], ['تمويل', '💰'], ['مال', '💰'], ['حاسب', '💻'], ['معلومات', '💻'], ['تجار', '🛒'], ['ادارة', '🏛️']];
function subjIcon(name) {
    const n = normAr(name);
    for (let i = 0; i < SUBJ_ICONS.length; i++) if (n.indexOf(SUBJ_ICONS[i][0]) !== -1) return SUBJ_ICONS[i][1];
    return '📘';
}

function renderSubjects(track) {
    currentTrack = track;
    const grid = document.getElementById(TRACK_IDS[track][0]);
    if (!grid) return;
    grid.innerHTML = '';

    const sid = TRACK_IDS[track][1];
    const trackSubjects = subjects.filter(s => s.track === track && matchSearch(s.name, sid));

    if (trackSubjects.length === 0) {
        grid.innerHTML = '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:2rem;">لا توجد مواد مطابقة.</p>';
        return;
    }

    trackSubjects.forEach(sub => {
        const card = document.createElement('div');
        card.className = 'subject-card';
        let deleteBtn = '';
        if (currentUser && currentUser.isAdmin) {
            deleteBtn = '<button class="delete-btn" onclick="deleteSubject(event, \'' + sub.id + '\')"><i class="fa-solid fa-trash"></i></button>' +
                '<button class="delete-btn edit-sub-btn" title="تعديل الاسم" onclick="renameSubject(event, \'' + sub.id + '\')"><i class="fa-solid fa-pen"></i></button>';
        }
        card.innerHTML = deleteBtn +
            '<div class="subject-icon-box">' + subjIcon(sub.name) + '</div>' +
            '<h3>' + sub.name + '</h3>' + (isFresh(sub.createdAt || sub.id, 's' + sub.id) ? '<span class="tag-new">🆕 جديد</span>' : '') +
            '<span class="time-ago">تمت الإضافة ' + timeAgo(sub.createdAt || sub.id) + '</span>' +
            '<span style="color:var(--primary-gold); font-size:0.85rem; margin-top:0.4rem; font-weight:bold;">تصفح المحتوى ←</span>';
        card.onclick = function() { openSubjectDetail(sub); };
        grid.appendChild(card);
    });
}

function openAddSubjectModal(track) {
    currentTrack = track;
    const input = document.getElementById('new-subject-name');
    if (input) input.value = '';
    const modal = document.getElementById('subject-modal');
    if (modal) modal.style.display = 'flex';
}

async function saveSubject() {
    const nameInput = document.getElementById('new-subject-name');
    if (!nameInput) return;
    const name = nameInput.value.trim();
    if (!name) return;

    const subId = String(Date.now());
    const newSub = { track: currentTrack, name: name, createdAt: Date.now() };

    try {
        await setDoc(doc(db, "subjects", subId), newSub);
        cacheClear();
        closeModal('subject-modal');
        await loadDataFromCloud();
        renderSubjects(currentTrack);
    } catch (e) {
        console.error("Error saving subject", e);
        alert('حدث خطأ أثناء حفظ المادة: ' + e.message);
    }
}

function renameSubject(e, id) {
    e.stopPropagation();
    const sub = subjects.find(function(x) { return String(x.id) === String(id); });
    if (!sub) return;
    genModal('✏️ تعديل اسم المادة', '<input type="text" id="rename-sub-in" class="form-control" style="width:100%;padding:0.7rem;" value="' + esc(sub.name) + '">' +
        '<button class="btn-submit" style="width:100%;margin-top:0.8rem;" onclick="saveSubjectName(\'' + sub.id + '\')">حفظ</button>');
}
async function saveSubjectName(id) {
    const v = (document.getElementById('rename-sub-in').value || '').trim();
    if (!v) { toast('اكتب الاسم'); return; }
    try {
        await setDoc(doc(db, 'subjects', String(id)), { name: v }, { merge: true });
        cacheClear(); rebuildIndexSoon();
        closeModal('gen-modal');
        await loadDataFromCloud();
        renderSubjects(currentTrack);
        toast('اتغير الاسم ✅');
    } catch (err) { console.error(err); toast('حصلت مشكلة'); }
}
window.renameSubject = renameSubject; window.saveSubjectName = saveSubjectName;

async function deleteSubject(e, id) {
    e.stopPropagation();
    try {
        await deleteDoc(doc(db, "subjects", String(id)));
        cacheClear();
        await loadDataFromCloud();
        renderSubjects(currentTrack);
    } catch (e) {
        console.error("Error deleting subject", e);
    }
}

async function openSubjectDetail(sub) {
    currentSubjectId = sub.id;
    const titleEl = document.getElementById('current-subject-title');
    const nameBar = document.getElementById('current-subject-name-bar');
    if (titleEl) titleEl.innerText = sub.name;
    if (nameBar) nameBar.innerText = sub.name;
    
    const ls = document.getElementById('search-lectures'); if (ls) ls.value = '';
    showPage('subject-detail');

    const list = document.getElementById('lectures-list');
    if (list) {
        list.innerHTML = '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:2rem;">جاري التحميل...</p>';
    }

    try {
        await loadLecturesOf(sub.id);
    } catch (e) {
        console.error("Lectures load error:", e);
        lectures = [];
    }
    renderLectures();
}

function goBackToTrack() {
    showPage(TRACK_IDS[currentTrack][2]);
}

let editingLectureId = null;

function openAddLectureModal() {
    editingLectureId = null;
    document.getElementById('lecture-modal-title').innerText = 'إضافة محاضرة جديدة';
    document.getElementById('saveLectureBtn').innerText = 'حفظ ونشر المحاضرة';
    document.getElementById('new-lecture-title').value = '';
    document.getElementById('lecture-images').value = '';
    document.getElementById('lecture-files').value = '';
    document.getElementById('lecture-videos').value = '';
    document.getElementById('lecture-existing').innerHTML = '';
    document.getElementById('lecture-links').innerHTML = '';
    addLinkRow();
    document.getElementById('lecture-modal').style.display = 'flex';
}

function openEditLecture(e, id) {
    if (e) e.stopPropagation();
    const lec = lectures.find(function(l) { return String(l.id) === String(id); });
    if (!lec) return;
    editingLectureId = lec.id;
    document.getElementById('lecture-modal-title').innerText = 'تعديل المحاضرة';
    document.getElementById('saveLectureBtn').innerText = 'حفظ التعديلات';
    document.getElementById('new-lecture-title').value = lec.title || '';
    document.getElementById('lecture-images').value = '';
    document.getElementById('lecture-files').value = '';
    document.getElementById('lecture-videos').value = '';

    let ex = '';
    [['images', 'الصور الحالية'], ['files', 'الملفات الحالية'], ['videos', 'فيديوهات مرفوعة']].forEach(function(k) {
        const arr = lec[k[0]] || [];
        if (!arr.length) return;
        ex += '<div class="existing-box"><b style="font-size:0.85rem;">' + k[1] + ' (علّم على اللي عايز تحذفه)</b>';
        arr.forEach(function(it, i) {
            ex += '<label class="existing-item"><input type="checkbox" data-kind="' + k[0] + '" data-i="' + i + '"> حذف: ' + esc(it.name) + '</label>';
        });
        ex += '</div>';
    });
    document.getElementById('lecture-existing').innerHTML = ex;

    const box = document.getElementById('lecture-links');
    box.innerHTML = '';
    (lec.links || []).forEach(function(lk) { addLinkRow(lk); });
    addLinkRow();
    document.getElementById('lecture-modal').style.display = 'flex';
}

function addLinkRow(data) {
    const box = document.getElementById('lecture-links');
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; flex-direction:column; gap:0.3rem; margin-bottom:0.6rem; padding:0.5rem; border:1px dashed var(--card-border); border-radius:8px;';
    row.innerHTML = '<input type="text" class="lk-title" placeholder="اسم الفيديو (مثال: شرح الفصل الأول)">' +
        '<input type="url" class="lk-url" placeholder="https://youtu.be/... (امسحه لو عايز تشيل الرابط)" dir="ltr">';
    if (data) {
        row.querySelector('.lk-title').value = data.name || '';
        row.querySelector('.lk-url').value = data.url || '';
    }
    box.appendChild(row);
}

function collectLinks() {
    const out = [];
    document.querySelectorAll('#lecture-links > div').forEach(function(row) {
        let url = row.querySelector('.lk-url').value.trim();
        const title = row.querySelector('.lk-title').value.trim();
        if (!url) return;
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        out.push({ name: title || 'فيديو الشرح', url: url });
    });
    return out;
}

function lectureOrderValue(l) {
    if (typeof l.order === 'number') return l.order;
    return Number(l.createdAt) || Number(l.id) || 0;
}

function sortedLecturesOfSubject() {
    return lectures
        .filter(function(l) { return String(l.subjectId) === String(currentSubjectId); })
        .sort(function(a, b) { return lectureOrderValue(a) - lectureOrderValue(b); });
}

async function moveLecture(e, id, dir) {
    e.stopPropagation();
    const list = sortedLecturesOfSubject();
    const i = list.findIndex(function(l) { return String(l.id) === String(id); });
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const t = list[i]; list[i] = list[j]; list[j] = t;
    const changed = [];
    list.forEach(function(l, k) {
        if (l.order !== k * 10) { l.order = k * 10; changed.push(l); }
    });
    renderLectures();
    try {
        for (let n = 0; n < changed.length; n++) {
            await setDoc(doc(db, 'lectures', String(changed[n].id)), { order: changed[n].order }, { merge: true });
        }
        cacheSet('lec_' + currentSubjectId, lectures);
        rebuildIndexSoon();
    } catch (err) {
        console.error('Move error', err);
        alert('تعذر حفظ الترتيب: ' + err.message);
    }
}

// ===== إعدادات Cloudinary =====
const CLOUD_NAME = 'flilvppv';
const UPLOAD_PRESET = 'kholasa';

async function uploadToCloudinary(file) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', UPLOAD_PRESET);
    const res = await fetch('https://api.cloudinary.com/v1_1/' + CLOUD_NAME + '/auto/upload', {
        method: 'POST',
        body: formData
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ? data.error.message : 'فشل الرفع');
    return data.secure_url;
}

function uploadWithProgress(file, onP) {
    return new Promise(function(resolve, reject) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('upload_preset', UPLOAD_PRESET);
        const x = new XMLHttpRequest();
        x.open('POST', 'https://api.cloudinary.com/v1_1/' + CLOUD_NAME + '/auto/upload');
        x.upload.onprogress = function(ev) { if (ev.lengthComputable && onP) onP(Math.round(ev.loaded / ev.total * 100)); };
        x.onload = function() {
            let d = {}; try { d = JSON.parse(x.responseText); } catch (e) {}
            if (x.status >= 200 && x.status < 300 && d.secure_url) resolve(d.secure_url);
            else reject(new Error((d.error && d.error.message) || 'فشل رفع الفيديو'));
        };
        x.onerror = function() { reject(new Error('مشكلة في النت أثناء رفع الفيديو')); };
        x.send(fd);
    });
}

async function uploadVideos(files) {
    const result = [];
    const btn = document.getElementById('saveLectureBtn');
    for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (f.size > 100 * 1024 * 1024) throw new Error('الفيديو "' + f.name + '" أكبر من 100 ميجا. صغّره أو حطه على يوتيوب وانسخ اللينك.');
        const url = await uploadWithProgress(f, function(p) { if (btn) btn.innerText = 'رفع فيديو ' + (i + 1) + '/' + files.length + ': ' + p + '% — لا تغلق الصفحة'; });
        result.push({ name: f.name.replace(/\.[^.]+$/, ''), data: url });
    }
    return result;
}

async function uploadFiles(files, folder, lectureId) {
    const result = [];
    for (let i = 0; i < files.length; i++) {
        const url = await uploadToCloudinary(files[i]);
        result.push({ name: files[i].name, data: url });
    }
    return result;
}

let isSavingLecture = false;

async function saveLectureData() {
    if (isSavingLecture) return;

    const title = document.getElementById('new-lecture-title').value.trim();
    if (!title) {
        alert('من فضلك اكتب عنوان المحاضرة');
        return;
    }

    const btn = document.getElementById('saveLectureBtn');
    isSavingLecture = true;
    if (btn) {
        btn.disabled = true;
        btn.innerText = 'جاري الرفع... لا تغلق الصفحة';
    }

    const lectureId = String(Date.now());

    try {
        const newImages = await uploadFiles(document.getElementById('lecture-images').files, 'images', lectureId);
        const links = collectLinks();
        const newFiles = await uploadFiles(document.getElementById('lecture-files').files, 'files', lectureId);
        const newVideos = await uploadVideos(document.getElementById('lecture-videos').files);

        if (editingLectureId) {
            const lec = lectures.find(function(l) { return String(l.id) === String(editingLectureId); }) || {};
            const keep = function(kind) {
                const drop = {};
                document.querySelectorAll('#lecture-existing input[data-kind="' + kind + '"]:checked').forEach(function(c) { drop[c.dataset.i] = true; });
                return (lec[kind] || []).filter(function(_, i) { return !drop[i]; });
            };
            await setDoc(doc(db, 'lectures', String(editingLectureId)), {
                title: title,
                images: keep('images').concat(newImages),
                files: keep('files').concat(newFiles),
                videos: keep('videos').concat(newVideos),
                links: links
            }, { merge: true });
            cacheClear();
            rebuildIndexSoon();
            closeModal('lecture-modal');
            editingLectureId = null;
            await loadLecturesOf(currentSubjectId, true);
            renderLectures();
            return;
        }

        const images = newImages;
        const files = newFiles;

        await setDoc(doc(db, "lectures", lectureId), {
            subjectId: String(currentSubjectId),
            title: title,
            images: images,
            links: links,
            files: files,
            videos: newVideos,
            order: Date.now(),
            createdAt: Date.now()
        });

        await syncLectureCount(1);
        cacheClear();
        rebuildIndexSoon();
        closeModal('lecture-modal');
        await loadDataFromCloud();
        await loadLecturesOf(currentSubjectId);
        renderLectures();
        updateStats();
    } catch (e) {
        console.error("Error saving lecture", e);
        alert('حدث خطأ أثناء الحفظ: ' + e.message);
    } finally {
        isSavingLecture = false;
        if (btn) {
            btn.disabled = false;
            btn.innerText = 'حفظ ونشر المحاضرة';
        }
    }
}

function renderLectures() {
    const list = document.getElementById('lectures-list');
    if (!list) return;
    list.innerHTML = '';

    const all = sortedLecturesOfSubject();
    const searching = !!(document.getElementById('search-lectures') || {}).value;
    const impOnly = !!(document.getElementById('imp-lectures') || {}).checked;
    const subLectures = all.filter(function(l) { return matchSearch(l.title, 'search-lectures') && (!impOnly || l.important); });
    const isAdmin = !!(currentUser && currentUser.isAdmin);

    // شريط التقدم
    const prog = document.getElementById('subject-progress');
    if (prog) {
        if (all.length && !isAdmin) {
            const done = all.filter(function(l) { return isStudied(l.id); }).length;
            const pct = Math.round(done / all.length * 100);
            prog.style.display = 'block';
            prog.innerHTML = 'تقدمك في المادة: ' + done + ' من ' + all.length + ' (' + pct + '%)<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
        } else {
            prog.style.display = 'none';
        }
    }

    if (subLectures.length === 0) {
        list.innerHTML = '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:2rem;">' + (searching ? 'لا توجد محاضرات مطابقة.' : 'لا توجد محاضرات مضافة لهذه المادة بعد.') + '</p>';
        return;
    }

    subLectures.forEach(function(lec, idx) {
        const card = document.createElement('div');
        card.className = 'subject-card';
        let tools = '';
        if (isAdmin) {
            tools = '<button class="delete-btn" onclick="deleteLecture(event, \'' + lec.id + '\')"><i class="fa-solid fa-trash"></i></button>' +
                '<div class="card-tools">' +
                '<button class="card-tool" title="تعديل" style="width:auto;padding:0 .6rem;font-size:.8rem;gap:.3rem;display:inline-flex;align-items:center;" onclick="openEditLecture(event, \'' + lec.id + '\')"><i class="fa-solid fa-pen"></i> تعديل</button>' +
                '<button class="card-tool' + (lec.important ? ' on' : '') + '" title="مهم للامتحان" onclick="toggleImportant(event, \'lec\', \'' + lec.id + '\')"><i class="fa-solid fa-star"></i></button>' +
                (searching ? '' :
                    '<button class="card-tool" title="قدّم" onclick="moveLecture(event, \'' + lec.id + '\', -1)"' + (idx === 0 ? ' disabled style="opacity:.3"' : '') + '><i class="fa-solid fa-arrow-up"></i></button>' +
                    '<button class="card-tool" title="أخّر" onclick="moveLecture(event, \'' + lec.id + '\', 1)"' + (idx === subLectures.length - 1 ? ' disabled style="opacity:.3"' : '') + '><i class="fa-solid fa-arrow-down"></i></button>') +
                '</div>';
        }
        card.innerHTML = tools +
            '<div class="subject-icon-box"><i class="fa-solid fa-file-lines"></i></div>' +
            '<h3>' + lec.title + '</h3>' + badgesHtml(lec) +
            '<span class="time-ago">تمت الإضافة ' + timeAgo(lec.createdAt || lec.id) + '</span>' +
            (!isAdmin && isStudied(lec.id) ? '<span class="done-badge">✅ تمت مذاكرتها</span>' : '') +
            '<span style="color:var(--primary-gold); font-size:0.85rem; margin-top:0.4rem; font-weight:bold;">فتح المحاضرة ←</span>';
        card.onclick = function() { openLectureDetail(lec); };
        list.appendChild(card);
    });
}

async function deleteLecture(e, id) {
    e.stopPropagation();
    try {
        await deleteDoc(doc(db, "lectures", String(id)));
        await syncLectureCount(-1);
        cacheClear();
        rebuildIndexSoon();
        await loadDataFromCloud();
        await loadLecturesOf(currentSubjectId);
        renderLectures();
        updateStats();
    } catch (e) {
        console.error("Error deleting lecture", e);
    }
}

function openLectureDetail(lec) {
    currentLectureId = lec.id;
    trackLecture(lec);
    document.getElementById('current-lecture-title').innerText = lec.title;
    showPage('lecture-detail');

    const contentList = document.getElementById('lecture-content-list');
    contentList.innerHTML = '';
    currentMediaData = lec;

    let htmlContent = '';
    htmlContent += lectureExtrasHtml(lec);

    if (currentUser && !currentUser.isAdmin) {
        const on = isStudied(lec.id);
        htmlContent += '<button id="studied-btn" class="studied-btn' + (on ? ' on' : '') + '" onclick="toggleStudied(\'' + lec.id + '\')">' + (on ? '✅ تمت مذاكرتها' : 'علّم كمتذاكرة ✓') + '</button>';
    }

    if (lec.images && lec.images.length > 0) {
        htmlContent += '<h3 style="color:var(--primary-gold); margin-bottom:1rem;"><i class="fa-solid fa-image"></i> الصور المرفقة (' + lec.images.length + ')</h3>';
        htmlContent += '<div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap:1rem; margin-bottom:2rem;">';
        for (let i = 0; i < lec.images.length; i++) {
            const img = lec.images[i];
            htmlContent += '<div style="background:var(--card-bg); border:1px solid var(--card-border); border-radius:12px; padding:0.8rem; text-align:center;">';
            htmlContent += '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-wm="' + esc(img.data) + '" alt="" draggable="false" style="width:100%; height:140px; border-radius:8px; object-fit:cover; margin-bottom:0.8rem; pointer-events:none;">';
            htmlContent += '<button onclick="viewMedia(\'image\', ' + i + ', \'images\')" style="background:var(--accent-cyan); color:#000; border:none; padding:0.4rem 0.8rem; border-radius:6px; font-weight:bold; cursor:pointer; font-size:0.8rem; width:100%;"><i class="fa-solid fa-eye"></i> مشاهدة مباشرة</button>';
            htmlContent += '</div>';
        }
        htmlContent += '</div>';
    }

    if (lec.links && lec.links.length > 0) {
        htmlContent += '<h3 style="color:var(--primary-gold); margin-bottom:1rem;"><i class="fa-brands fa-youtube"></i> فيديوهات الشرح (' + lec.links.length + ')</h3>';
        htmlContent += '<div style="display:flex; flex-direction:column; gap:0.8rem; margin-bottom:2rem;">';
        for (let i = 0; i < lec.links.length; i++) {
            const lk = lec.links[i];
            htmlContent += '<a href="' + esc(lk.url) + '" target="_blank" rel="noopener noreferrer" style="background:var(--card-bg); border:1px solid var(--card-border); border-radius:12px; padding:1rem; display:flex; justify-content:space-between; align-items:center; gap:0.5rem; text-decoration:none; color:var(--text-main);">';
            htmlContent += '<span style="font-weight:bold;">' + esc(lk.name) + '</span>';
            htmlContent += '<span style="background:var(--accent-cyan); color:#000; padding:0.4rem 0.9rem; border-radius:6px; font-weight:bold; font-size:0.8rem; white-space:nowrap;"><i class="fa-solid fa-play"></i> مشاهدة</span>';
            htmlContent += '</a>';
        }
        htmlContent += '</div>';
    }

    // فيديوهات قديمة مرفوعة على الموقع (لو موجودة)
    if (lec.videos && lec.videos.length > 0) {
        htmlContent += '<h3 style="color:var(--primary-gold); margin-bottom:1rem;"><i class="fa-solid fa-video"></i> فيديوهات مرفوعة (' + lec.videos.length + ')</h3>';
        htmlContent += '<div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap:1rem; margin-bottom:2rem;">';
        for (let i = 0; i < lec.videos.length; i++) {
            const vid = lec.videos[i];
            htmlContent += '<div style="background:var(--card-bg); border:1px solid var(--card-border); border-radius:12px; padding:0.8rem; text-align:center;">';
            htmlContent += '<p style="font-weight:bold; margin-bottom:0.6rem; font-size:0.9rem;">' + esc(vid.name) + '</p>';
            htmlContent += '<button onclick="viewMedia(\'video\', ' + i + ', \'videos\')" style="background:var(--accent-cyan); color:#000; border:none; padding:0.4rem 0.9rem; border-radius:6px; font-weight:bold; cursor:pointer; font-size:0.8rem; width:100%;"><i class="fa-solid fa-play"></i> مشاهدة مباشرة</button>';
            htmlContent += '</div>';
        }
        htmlContent += '</div>';
    }

    if (lec.files && lec.files.length > 0) {
        htmlContent += '<h3 style="color:var(--primary-gold); margin-bottom:1rem;"><i class="fa-solid fa-file"></i> الملفات والـ PDF (' + lec.files.length + ')</h3>';
        htmlContent += '<div style="display:flex; flex-direction:column; gap:0.8rem; margin-bottom:2rem;">';
        for (let i = 0; i < lec.files.length; i++) {
            const file = lec.files[i];
            htmlContent += '<div style="background:var(--card-bg); border:1px solid var(--card-border); border-radius:12px; padding:1rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">';
            htmlContent += '<span style="font-weight:bold;">' + file.name + '</span>';
            htmlContent += '<button onclick="viewMedia(\'pdf\', ' + i + ', \'files\')" style="background:var(--accent-cyan); color:#000; border:none; padding:0.4rem 0.9rem; border-radius:6px; font-weight:bold; cursor:pointer; font-size:0.8rem;"><i class="fa-solid fa-eye"></i> معاينة بالموقع</button>';
            htmlContent += '</div>';
        }
        htmlContent += '</div>';
    }

    if (!htmlContent) {
        htmlContent = '<p style="color:var(--text-muted); text-align:center; padding:2rem;">لا توجد محتويات مرفقة في هذه المحاضرة.</p>';
    }

    contentList.innerHTML = htmlContent;
    hydrateThumbs(contentList);
}

function goBackToSubject() {
    const sub = subjects.find(s => s.id === currentSubjectId);
    if (sub) openSubjectDetail(sub);
}

// ==========================================================
//  بنك الأسئلة
// ==========================================================
function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const TYPE_LABEL = { tf: 'صح وغلط', mcq: 'اختيار من متعدد', essay: 'مقالي' };

function qType(quiz, q) { return q.type || quiz.type || 'mcq'; }

let quizRun = null;       // محاولة الحل الحالية
let quizWrong = [];       // الأسئلة اللي الطالب غلط فيها في آخر محاولة مصححة
let quizTimerId = null;

function renderQuizzes() {
    const grid = document.getElementById('quizzes-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (quizzes.length === 0) {
        grid.innerHTML = '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:2rem;">لا يوجد اختبارات مضافة بعد.</p>';
        return;
    }

    const impQ = !!(document.getElementById('imp-quizzes') || {}).checked;
    const shownQuizzes = quizzes.filter(function(q) { return matchSearch(q.title, 'search-quizzes') && (!impQ || q.important); });
    if (shownQuizzes.length === 0) {
        grid.innerHTML = '<p style="color:var(--text-muted); grid-column:1/-1; text-align:center; padding:2rem;">لا توجد اختبارات مطابقة.</p>';
        return;
    }
    shownQuizzes.forEach(quiz => {
        const card = document.createElement('div');
        card.className = 'subject-card';
        let deleteBtn = '';
        if (currentUser && currentUser.isAdmin) {
            deleteBtn = '<button class="delete-btn" onclick="deleteQuiz(event, \'' + quiz.id + '\')"><i class="fa-solid fa-trash"></i></button>' +
                '<div class="card-tools"><button class="card-tool" title="تعديل" onclick="editQuiz(event, \'' + quiz.id + '\')"><i class="fa-solid fa-pen"></i></button>' +
                '<button class="card-tool' + (quiz.important ? ' on' : '') + '" title="مهم للامتحان" onclick="toggleImportant(event, \'quiz\', \'' + quiz.id + '\')"><i class="fa-solid fa-star"></i></button></div>';
        }
        const n = (quiz.questions || []).length;
        const timeTxt = quiz.timeLimit > 0 ? ' • ⏱ ' + quiz.timeLimit + ' دقيقة' : '';
        card.innerHTML = deleteBtn +
            '<div class="subject-icon-box"><i class="fa-solid fa-pen-to-square"></i></div>' +
            '<h3>' + esc(quiz.title) + '</h3>' + badgesHtml(quiz) +
            '<span class="time-ago">' + n + ' سؤال' + timeTxt + '</span>' +
            '<span class="time-ago">تمت الإضافة ' + timeAgo(quiz.createdAt || quiz.id) + '</span>' +
            '<span style="color:var(--primary-gold); font-size:0.85rem; margin-top:0.4rem; font-weight:bold;">دخول للاختبار ←</span>';
        card.onclick = function() { openQuizStart(quiz); };
        grid.appendChild(card);
    });
}

// ---------- بناء الاختبار (للأدمن) ----------
function openAddQuizModal(quiz) {
    editingQuizObj = (quiz && quiz.questions) ? quiz : null;
    editingQuizId = editingQuizObj ? editingQuizObj.id : null;
    document.getElementById('quiz-modal-title').innerText = editingQuizObj ? 'تعديل الاختبار' : 'إضافة اختبار جديد';
    document.getElementById('quiz-save-btn').innerText = editingQuizObj ? 'حفظ التعديلات' : 'حفظ ونشر الاختبار';
    document.getElementById('quiz-title-input').value = '';
    document.getElementById('quiz-time-input').value = '0';
    const imgInput = document.getElementById('quiz-image-input');
    if (imgInput) imgInput.value = '';
    document.getElementById('quiz-builder-area').innerHTML = '';
    document.getElementById('quiz-import-text').value = '';
    document.getElementById('quiz-import-msg').innerText = '';
    builderQuestions = [];
    if (editingQuizObj) {
        document.getElementById('quiz-title-input').value = editingQuizObj.title || '';
        document.getElementById('quiz-time-input').value = editingQuizObj.timeLimit || 0;
        editingQuizObj.questions.forEach(function(q) { addQuestionField(Object.assign({}, q, { type: qType(editingQuizObj, q) })); });
    } else {
        addQuestionField();
    }
    document.getElementById('quiz-modal').style.display = 'flex';
}

function renumberBuilder() {
    const boxes = document.querySelectorAll('#quiz-builder-area .qb');
    boxes.forEach(function(b, i) {
        b.querySelector('.qb-num').innerText = 'سؤال ' + (i + 1) + ' — ' + TYPE_LABEL[b.dataset.type];
    });
    const c = document.getElementById('quiz-q-count');
    if (c) c.innerText = boxes.length;
}

function addQuestionField(data) {
    const area = document.getElementById('quiz-builder-area');
    const type = (data && data.type) ? data.type : document.getElementById('new-q-type').value;

    const box = document.createElement('div');
    box.className = 'qb';
    box.dataset.type = type;

    let inner = '<div class="qb-head"><b class="qb-num"></b>' +
        '<button type="button" class="qb-del" title="حذف السؤال">✕</button></div>' +
        '<div class="form-group" style="margin-bottom:0.5rem;"><textarea class="q-text" rows="2" placeholder="نص السؤال"></textarea></div>';

    if (type === 'tf') {
        inner += '<div class="form-group" style="margin-bottom:0.3rem;"><label>الإجابة الصحيحة</label><select class="q-correct"><option value="صح">صح ✅</option><option value="غلط">غلط ❌</option></select></div>';
    } else if (type === 'mcq') {
        const n = Math.max(4, data && data.options ? data.options.length : 4);
        let opts = '', sel = '';
        for (let i = 1; i <= n; i++) {
            opts += '<input type="text" class="q-opt" placeholder="الخيار ' + i + '" style="margin-bottom:0.3rem;">';
            sel += '<option value="' + i + '">' + i + '</option>';
        }
        inner += opts + '<div class="form-group" style="margin:0.3rem 0 0;"><label>رقم الإجابة الصحيحة</label><select class="q-correct">' + sel + '</select></div>';
    } else {
        inner += '<div class="form-group" style="margin-bottom:0.3rem;"><label>الإجابة النموذجية (للمراجعة)</label><textarea class="q-correct" rows="2" placeholder="الإجابة النموذجية"></textarea></div>';
    }
    box.innerHTML = inner;

    if (data) {
        box.querySelector('.q-text').value = data.text || '';
        if (type === 'mcq') {
            box.querySelectorAll('.q-opt').forEach(function(el, i) { el.value = (data.options && data.options[i]) || ''; });
        }
        const c = box.querySelector('.q-correct');
        if (c && data.correct != null) c.value = data.correct;
    }

    box.querySelector('.qb-del').onclick = function() { box.remove(); renumberBuilder(); };
    area.appendChild(box);
    builderQuestions.push(box);
    renumberBuilder();
    if (!data) {
        box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        box.querySelector('.q-text').focus();
    }
}

// ---------- استيراد أسئلة من نص ----------
const LETTER_IDX = { 'أ': 0, 'ا': 0, 'a': 0, 'A': 0, '1': 0, 'ب': 1, 'b': 1, 'B': 1, '2': 1, 'ج': 2, 'c': 2, 'C': 2, '3': 2, 'د': 3, 'd': 3, 'D': 3, '4': 3, 'هـ': 4, 'ه': 4, 'e': 4, 'E': 4, '5': 4, 'و': 5, 'f': 5, 'F': 5, '6': 5 };

function parseImportText(text) {
    const result = [];
    const errors = [];
    const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map(function(b) { return b.trim(); }).filter(Boolean);

    blocks.forEach(function(block, bi) {
        const lines = block.split('\n').map(function(l) { return l.trim(); }).filter(Boolean);
        let type = null;
        let qText = '', options = [], answer = '';
        let mode = '';

        lines.forEach(function(line) {
            let m;
            if ((m = line.match(/^\[(.+?)\]\s*(.*)$/)) && !qText && options.length === 0) {
                const tag = m[1].trim();
                if (/صح|غلط|tf|true/i.test(tag)) type = 'tf';
                else if (/مقال|essay/i.test(tag)) type = 'essay';
                else if (/اختيار|mcq|متعدد/i.test(tag)) type = 'mcq';
                if (m[2]) { qText = m[2]; mode = 'q'; }
                return;
            }
            if ((m = line.match(/^(?:السؤال|سؤال|س|Q|Question)\s*\d*\s*[:：\-\.]\s*(.*)$/i))) { qText = m[1]; mode = 'q'; return; }
            if ((m = line.match(/^(?:الإجابة|الاجابة|الإجابه|الاجابه|إجابة|اجابة|Answer|Ans)\s*[:：\-]\s*(.*)$/i))) { answer = m[1].trim(); mode = 'a'; return; }
            if (qText && (m = line.match(/^(أ|ا|ب|ج|د|هـ|ه|و|[A-Fa-f]|[1-6])\s*[:：\)\.\-]\s*(.+)$/)) && mode !== 'a') {
                options[LETTER_IDX[m[1]] != null ? LETTER_IDX[m[1]] : options.length] = m[2].trim();
                mode = 'o';
                return;
            }
            if (mode === 'q') qText += ' ' + line;
            else if (mode === 'a') answer += ' ' + line;
            else if (mode === 'o' && options.length) options[options.length - 1] += ' ' + line;
            else if (!qText) { qText = line; mode = 'q'; }
        });

        options = options.filter(function(o) { return o != null && o !== ''; });
        qText = qText.trim();

        if (!qText) { errors.push(bi + 1); return; }

        if (!type) {
            if (options.length >= 2) type = 'mcq';
            else if (/^(صح|غلط|خطأ|خطا|true|false|✓|✗)/i.test(answer)) type = 'tf';
            else type = 'essay';
        }

        if (type === 'tf') {
            if (/^(صح|true|✓|صحيح)/i.test(answer)) answer = 'صح';
            else if (/^(غلط|خطأ|خطا|false|✗|خاطئ)/i.test(answer)) answer = 'غلط';
            else { errors.push(bi + 1); return; }
            result.push({ type: 'tf', text: qText, correct: answer, options: [] });
        } else if (type === 'mcq') {
            if (options.length < 2) { errors.push(bi + 1); return; }
            let idx = -1;
            const a = answer.replace(/[\s\)\.]/g, '');
            if (LETTER_IDX[a] != null) idx = LETTER_IDX[a];
            else {
                idx = options.findIndex(function(o) { return o.trim() === answer.trim(); });
            }
            if (idx < 0 || idx >= options.length) { errors.push(bi + 1); return; }
            result.push({ type: 'mcq', text: qText, correct: String(idx + 1), options: options });
        } else {
            result.push({ type: 'essay', text: qText, correct: answer, options: [] });
        }
    });

    return { questions: result, errors: errors };
}

function importQuestions() {
    const ta = document.getElementById('quiz-import-text');
    const msg = document.getElementById('quiz-import-msg');
    const r = parseImportText(ta.value);
    // لو فيه صندوق فاضي لوحده نشيله قبل الإضافة
    document.querySelectorAll('#quiz-builder-area .qb').forEach(function(b) {
        if (!b.querySelector('.q-text').value.trim()) b.remove();
    });
    r.questions.forEach(function(q) { addQuestionField(q); });
    renumberBuilder();
    let t = 'تمت إضافة ' + r.questions.length + ' سؤال.';
    if (r.errors.length) t += ' تعذر قراءة الأسئلة رقم: ' + r.errors.join('، ') + ' (راجع تنسيقها).';
    msg.innerText = t;
    if (r.questions.length) ta.value = '';
}

let isSavingQuiz = false;

async function saveQuizData() {
    if (isSavingQuiz) return;
    const title = document.getElementById('quiz-title-input').value.trim();
    const imgInput = document.getElementById('quiz-image-input');
    const timeLimit = Math.max(0, parseInt(document.getElementById('quiz-time-input').value, 10) || 0);

    if (!title) { alert('اكتب عنوان الاختبار'); return; }

    const questions = [];
    const boxes = document.querySelectorAll('#quiz-builder-area .qb');
    let bad = 0;

    boxes.forEach(function(box, i) {
        if (bad) return;
        const type = box.dataset.type;
        const text = box.querySelector('.q-text').value.trim();
        if (!text) return;
        const correct = box.querySelector('.q-correct').value.trim();
        let options = [];

        if (type === 'mcq') {
            box.querySelectorAll('.q-opt').forEach(function(el) { options.push(el.value.trim()); });
            const chosen = parseInt(correct, 10) - 1;
            if (!options[chosen]) { bad = i + 1; return; }
            // نشيل الخيارات الفاضية مع تظبيط رقم الإجابة
            const mapped = options.map(function(o, k) { return { o: o, k: k }; }).filter(function(x) { return x.o; });
            const newCorrect = mapped.findIndex(function(x) { return x.k === chosen; }) + 1;
            if (mapped.length < 2) { bad = i + 1; return; }
            questions.push({ id: questions.length + 1, type: 'mcq', text: text, correct: String(newCorrect), options: mapped.map(function(x) { return x.o; }) });
        } else {
            questions.push({ id: questions.length + 1, type: type, text: text, correct: correct, options: [] });
        }
    });

    if (bad) { alert('السؤال رقم ' + bad + ' ناقص: لازم خيارين على الأقل والإجابة الصحيحة تكون خيار مكتوب.'); return; }
    if (questions.length === 0) { alert('أضف سؤال واحد على الأقل'); return; }

    isSavingQuiz = true;
    const quizId = editingQuizId || String(Date.now());

    try {
        let imageUrl = editingQuizObj ? (editingQuizObj.image || null) : null;
        if (imgInput && imgInput.files.length > 0) {
            imageUrl = await uploadToCloudinary(imgInput.files[0]);
        }

        const newQuiz = { title: title, timeLimit: timeLimit, image: imageUrl, questions: questions, createdAt: editingQuizObj ? (editingQuizObj.createdAt || Date.now()) : Date.now(), important: editingQuizObj ? !!editingQuizObj.important : false };
        await setDoc(doc(db, "quizzes", quizId), newQuiz);
        editingQuizId = null; editingQuizObj = null;
        cacheClear();
        rebuildIndexSoon();
        closeModal('quiz-modal');
        await loadQuizzes(true);
        renderQuizzes();
    } catch (e) {
        console.error("Error saving quiz", e);
        showErr(e, 'حفظ الاختبار');
    }
    isSavingQuiz = false;
}

async function deleteQuiz(e, id) {
    e.stopPropagation();
    if (!confirm('متأكد إنك عايز تحذف الاختبار؟')) return;
    try {
        await deleteDoc(doc(db, "quizzes", String(id)));
        cacheClear();
        rebuildIndexSoon();
        await loadQuizzes(true);
        renderQuizzes();
    } catch (err) {
        console.error("Error deleting quiz", err);
    }
}

// ---------- بداية الحل ----------
function openQuizStart(quiz) {
    activeQuiz = quiz;
    trackQuiz(quiz);
    const total = quiz.questions.length;
    document.getElementById('qs-title').innerText = quiz.title;
    document.getElementById('qs-info').innerText = total + ' سؤال' + (quiz.timeLimit > 0 ? ' • مدة الاختبار ' + quiz.timeLimit + ' دقيقة' : ' • بدون وقت محدد');

    const sel = document.getElementById('qs-count');
    sel.innerHTML = '<option value="all">كل الأسئلة (' + total + ')</option>';
    [10, 20, 30, 50, 100].forEach(function(n) {
        if (n < total) sel.innerHTML += '<option value="' + n + '">' + n + ' سؤال</option>';
    });
    document.querySelector('input[name="qs-mode"][value="first"]').checked = true;
    document.getElementById('qs-time-note').innerText = quiz.timeLimit > 0 ? 'لو اخترت عدد أقل، الوقت بيقل بنفس النسبة.' : '';
    document.getElementById('quiz-start-modal').style.display = 'flex';
}

function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
}

function attemptKey(quizId) {
    return 'kh_done_' + quizId + '_' + (currentUser ? currentUser.uid : '');
}

// هل الطالب حل الاختبار ده وتصحح قبل كده؟ (الأدمن دايماً مسموح له)
async function hasAttempted(quizId) {
    if (!currentUser || currentUser.isAdmin) return false;
    try { if (localStorage.getItem(attemptKey(quizId)) === '1') return true; } catch (e) {}
    try {
        const snap = await getDoc(doc(db, 'attempts', quizId + '_' + currentUser.uid));
        if (snap.exists()) {
            try { localStorage.setItem(attemptKey(quizId), '1'); } catch (e) {}
            return true;
        }
    } catch (e) {
        console.error('Attempt check error:', e);
    }
    return false;
}

async function markAttempt(quizId) {
    if (!currentUser || currentUser.isAdmin) return;
    try { localStorage.setItem(attemptKey(quizId), '1'); } catch (e) {}
    try {
        await setDoc(doc(db, 'attempts', quizId + '_' + currentUser.uid), { quizId: quizId, uid: currentUser.uid, at: Date.now() });
    } catch (e) {
        console.error('Mark attempt error:', e);
    }
}

async function startQuiz() {
    const startBtn = document.querySelector('#quiz-start-modal .btn-submit');
    if (startBtn) { startBtn.disabled = true; startBtn.innerText = 'جاري التحضير...'; }
    const practice = await hasAttempted(activeQuiz.id);
    if (startBtn) { startBtn.disabled = false; startBtn.innerText = 'بدء الاختبار الان'; }
    const total = activeQuiz.questions.length;
    const v = document.getElementById('qs-count').value;
    const n = v === 'all' ? total : Math.min(total, parseInt(v, 10));
    const mode = document.querySelector('input[name="qs-mode"]:checked').value;
    let list = mode === 'random' ? shuffle(activeQuiz.questions) : activeQuiz.questions.slice();
    list = list.slice(0, n);

    const minutes = activeQuiz.timeLimit > 0 ? Math.max(1, Math.ceil(activeQuiz.timeLimit * n / total)) : 0;
    quizRun = {
        questions: list,
        minutes: minutes,
        startedAt: Date.now(),
        endAt: minutes ? Date.now() + minutes * 60000 : 0,
        submitted: false,
        practice: practice
    };
    closeModal('quiz-start-modal');
    renderQuizSolvePage();
}

function stopQuizTimer() {
    if (quizTimerId) { clearInterval(quizTimerId); quizTimerId = null; }
    const el = document.getElementById('quiz-timer');
    if (el) el.classList.remove('on', 'low');
}

function startQuizTimer() {
    stopQuizTimer();
    if (!quizRun || !quizRun.endAt) return;
    const el = document.getElementById('quiz-timer');
    const txt = document.getElementById('quiz-timer-text');
    if (el) el.classList.add('on');
    function tick() {
        const left = quizRun.endAt - Date.now();
        if (left <= 0) {
            if (txt) txt.innerText = '00:00';
            submitQuizAnswers(true);
            return;
        }
        if (txt) txt.innerText = fmt(left);
        if (el) el.classList.toggle('low', left <= 60000);
    }
    tick();
    quizTimerId = setInterval(tick, 500);
}

function renderQuizSolvePage() {
    document.getElementById('quiz-solve-title').innerText = activeQuiz.title;
    showPage('quiz-solve');
    window.scrollTo({ top: 0 });

    const body = document.getElementById('quiz-questions-body');
    let html = '';

    if (quizRun.exam) {
        html += '<div class="practice-note">🎓 امتحان حقيقي: وقت صارم وبيتسلم تلقائي، ومش بيدخل في الترتيب.</div>';
    } else if (quizRun.review) {
        html += '<div class="practice-note">📝 وضع مراجعة الأخطاء: بتحل الأسئلة اللي غلطت فيها بس، وهتشوف الصح بعد التسليم. مفيش درجة ولا ترتيب.</div>';
    } else if (quizRun.practice) {
        html += '<div class="practice-note">⚠️ دي محاولة إضافية: تقدر تحل وتراجع الأسئلة، لكن مش هيتم تصحيحها ولا تدخل في الترتيب. التصحيح بيظهر في المحاولة الأولى بس.</div>';
    }

    if (activeQuiz.image) {
        html += '<div style="text-align:center; margin-bottom:1.5rem;"><img src="' + esc(activeQuiz.image) + '" style="max-width:100%; border-radius:12px; border:1px solid var(--card-border);"></div>';
    }

    quizRun.questions.forEach(function(q, idx) {
        const type = qType(activeQuiz, q);
        html += '<div class="quiz-item-box"><h4 style="color:var(--primary-gold); margin-bottom:0.8rem; line-height:1.8;">سـ ' + (idx + 1) + ': ' + esc(q.text) + '</h4>';
        if (!isAdminNow()) html += '<div class="q-tools"><button type="button" id="star-' + idx + '" class="q-tool' + (starsGet()[starKey(q)] ? ' on' : '') + '" onclick="toggleStar(' + idx + ')">⭐ مميز</button><button type="button" class="q-tool" onclick="reportQuestion(' + idx + ')">🚩 بلّغ عن خطأ</button></div>';

        if (type === 'tf') {
            html += '<label class="quiz-option-label"><input type="radio" name="q_' + idx + '" value="صح"> (✅) صح</label>';
            html += '<label class="quiz-option-label"><input type="radio" name="q_' + idx + '" value="غلط"> (❌) غلط</label>';
        } else if (type === 'mcq') {
            (q.options || []).forEach(function(opt, optIdx) {
                html += '<label class="quiz-option-label"><input type="radio" name="q_' + idx + '" value="' + (optIdx + 1) + '"> ' + (optIdx + 1) + '. ' + esc(opt) + '</label>';
            });
        } else {
            html += '<textarea name="q_' + idx + '" placeholder="اكتب إجابتك هنا..." rows="3" style="width:100%; padding:0.8rem; background:var(--input-bg); border:1px solid var(--card-border); border-radius:8px; color:var(--text-main); outline:none; margin-top:0.5rem;"></textarea>';
        }
        html += '</div>';
    });

    html += '<button id="quiz-submit-btn" class="btn-submit" style="padding:1rem; font-size:1.1rem; margin-top:1rem;" onclick="submitQuizAnswers()">ارسال الحل والتصحيح التلقائي</button>';
    html += '<div id="quiz-results-area" style="margin-top:1.5rem;"></div>';

    body.innerHTML = html;
    startQuizTimer();
}

function reviewMistakes() {
    if (!quizWrong.length) return;
    quizRun = {
        questions: quizWrong.slice(),
        minutes: 0,
        startedAt: Date.now(),
        endAt: 0,
        submitted: false,
        practice: true,
        review: true
    };
    renderQuizSolvePage();
}

function gradeOf(score, percent) {
    if (score === 0) return { label: 'راسب', cls: 'g-fail' };
    if (percent < 40) return { label: 'مقبول', cls: 'g-ok' };
    if (percent < 70) return { label: 'جيد', cls: 'g-good' };
    if (percent < 90) return { label: 'جيد جداً', cls: 'g-vgood' };
    return { label: 'ممتاز', cls: 'g-excellent' };
}

function submitQuizAnswers(auto) {
    if (!quizRun || quizRun.submitted) return;
    quizRun.submitted = true;
    stopQuizTimer();

    // وضع مراجعة الأخطاء: تصحيح فوري بدون درجة وبدون ترتيب
    if (quizRun.review) {
        let right = 0;
        document.querySelectorAll('#quiz-questions-body input, #quiz-questions-body textarea').forEach(function(el) { el.disabled = true; });
        const boxes = document.querySelectorAll('#quiz-questions-body .quiz-item-box');
        quizRun.questions.forEach(function(q, idx) {
            const sel = document.querySelector('input[name="q_' + idx + '"]:checked');
            const ok = !!sel && sel.value === String(q.correct);
            if (ok) right++;
            const type = qType(activeQuiz, q);
            const corr = type === 'mcq' ? q.correct + '. ' + ((q.options || [])[parseInt(q.correct, 10) - 1] || '') : q.correct;
            const m = document.createElement('div');
            m.className = 'review-mark ' + (ok ? 'ok' : 'bad');
            m.textContent = ok ? '✔ إجابة صحيحة' : '✖ الإجابة الصحيحة: ' + corr;
            if (boxes[idx]) boxes[idx].appendChild(m);
        });
        const sbr = document.getElementById('quiz-submit-btn');
        if (sbr) sbr.style.display = 'none';
        const areaR = document.getElementById('quiz-results-area');
        areaR.innerHTML = '<div class="quiz-result-card"><h3 style="text-align:center; color:var(--accent-cyan);">انتهت المراجعة</h3><p style="text-align:center; margin-top:0.6rem;">صح ' + right + ' من ' + quizRun.questions.length + ' (للمراجعة بس، مش بتدخل في الدرجة).</p></div>';
        areaR.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }

    // محاولة إضافية: بدون تصحيح وبدون ترتيب
    if (quizRun.practice) {
        document.querySelectorAll('#quiz-questions-body input, #quiz-questions-body textarea').forEach(function(el) { el.disabled = true; });
        const sbp = document.getElementById('quiz-submit-btn');
        if (sbp) sbp.style.display = 'none';
        const areaP = document.getElementById('quiz-results-area');
        areaP.innerHTML = '<div class="quiz-result-card"><h3 style="text-align:center; color:var(--accent-cyan);">تم تسليم إجاباتك</h3>' +
            (auto ? '<p style="text-align:center; color:var(--danger); margin-top:0.4rem;">⏱ انتهى الوقت</p>' : '') +
            '<p style="text-align:center; color:var(--text-muted); margin-top:0.8rem; line-height:1.8;">دي مش محاولتك الأولى في الاختبار ده، فمفيش تصحيح ولا درجة. تقدر ترجع تراجع الأسئلة بالأعلى.</p></div>';
        areaP.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }

    // أول محاولة: نسجلها فوراً عشان المرات الجاية تبقى بدون تصحيح
    if (!quizRun.exam) markAttempt(activeQuiz.id);
    const statRows = [];

    const timeSec = Math.round((Date.now() - quizRun.startedAt) / 1000);
    let score = 0, gradable = 0;
    let review = '';
    quizWrong = [];

    quizRun.questions.forEach(function(q, idx) {
        const type = qType(activeQuiz, q);
        let userAns = '';
        let ok = null;

        if (type === 'essay') {
            const ta = document.querySelector('textarea[name="q_' + idx + '"]');
            userAns = ta ? ta.value.trim() : '';
        } else {
            gradable++;
            const sel = document.querySelector('input[name="q_' + idx + '"]:checked');
            userAns = sel ? sel.value : '';
            ok = (userAns === String(q.correct));
            statRows.push({ id: q.id, ok: ok });
            if (ok) score++;
            else quizWrong.push(q);
        }

        function show(ans) {
            if (!ans) return 'لم يتم الحل';
            if (type === 'mcq') return ans + '. ' + esc((q.options || [])[parseInt(ans, 10) - 1] || '');
            return esc(ans);
        }

        review += '<div style="border-bottom:1px dashed var(--card-border); padding:0.8rem 0; text-align:right;">';
        review += '<p style="font-weight:bold; line-height:1.8;">' + (idx + 1) + '. ' + esc(q.text) + '</p>';
        if (type === 'essay') {
            review += '<p style="font-size:0.85rem;">إجابتك: ' + (userAns ? esc(userAns) : 'فارغ') + '</p>';
            review += '<p style="font-size:0.8rem; color:var(--primary-gold); margin-top:0.2rem;">الإجابة النموذجية: ' + esc(q.correct) + '</p>';
        } else {
            review += '<p style="font-size:0.85rem; color:' + (ok ? 'var(--primary-gold)' : 'var(--danger)') + ';">إجابتك: ' + show(userAns) + (ok ? ' ✔' : ' ✖') + '</p>';
            if (!ok) review += '<p style="font-size:0.85rem; color:var(--primary-gold);">الإجابة الصحيحة: ' + show(String(q.correct)) + '</p>';
        }
        review += '</div>';
    });

    document.querySelectorAll('#quiz-questions-body input, #quiz-questions-body textarea').forEach(function(el) { el.disabled = true; });
    const sb = document.getElementById('quiz-submit-btn');
    if (sb) sb.style.display = 'none';

    let head = '<div class="quiz-result-card">';
    head += '<h3 style="color:var(--accent-cyan); text-align:center;">نتيجة ' + esc(currentUser ? currentUser.name : '') + '</h3>';
    if (auto) head += '<p style="text-align:center; color:var(--danger); margin-top:0.4rem;">⏱ انتهى الوقت وتم تسليم إجاباتك تلقائياً</p>';

    let percent = 0;
    if (gradable > 0) {
        percent = Math.round(score / gradable * 1000) / 10;
        const g = gradeOf(score, percent);
        head += '<div class="grade-badge ' + g.cls + '">' + g.label + '</div>';
        head += '<h2 style="text-align:center; color:var(--primary-gold);">' + score + ' من ' + gradable + ' — ' + percent + '%</h2>';
    } else {
        head += '<p style="text-align:center; margin-top:0.8rem;">الأسئلة كلها مقالية، قارن إجاباتك بالنموذجية.</p>';
    }
    head += '<p style="text-align:center; color:var(--text-muted); font-size:0.85rem; margin-top:0.4rem;">الوقت المستغرق: ' + fmt(timeSec * 1000) + '</p>';
    head += '<p id="quiz-save-note" style="text-align:center; font-size:0.85rem; margin-top:0.4rem; color:var(--text-muted);"></p>';
    if (gradable > 0 && !quizRun.exam) head += '<button class="btn-track-secondary" style="margin:0.8rem auto 0; width:100%; max-width:260px;" onclick="openLeaderboard(\'' + activeQuiz.id + '\')"><i class="fa-solid fa-trophy"></i> عرض الترتيب</button>';
    if (gradable > 0) head += '<button class="btn-track-secondary" style="margin:0.6rem auto 0; width:100%; max-width:260px;" onclick="shareResult()"><i class="fa-brands fa-whatsapp"></i> شارك نتيجتك</button>';
    if (quizWrong.length) head += '<button class="btn-track-secondary" style="margin:0.6rem auto 0; width:100%; max-width:260px;" onclick="reviewMistakes()"><i class="fa-solid fa-rotate-left"></i> راجع أخطائي (' + quizWrong.length + ')</button>';
    if (quizRun.questions.some(function(q) { return qType(activeQuiz, q) === 'essay'; })) {
        head += '<p style="text-align:center; color:var(--text-muted); font-size:0.78rem; margin-top:0.6rem;">الأسئلة المقالية لا تدخل في الدرجة.</p>';
    }
    head += '<div style="margin-top:1rem;">' + review + '</div></div>';

    const area = document.getElementById('quiz-results-area');
    area.innerHTML = head;
    area.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (gradable > 0 && percent >= 80) celebrate(percent);

    if (gradable > 0) {
        const gg = gradeOf(score, percent);
        lastShare = { name: currentUser ? currentUser.name : '', title: activeQuiz.title, percent: percent, score: score, total: gradable, grade: gg.label };
    }
    if (!quizRun.exam && !isAdminNow()) {
        const sd = { n: increment(1) };
        statRows.forEach(function(r) { sd['t' + r.id] = increment(1); if (!r.ok) sd['w' + r.id] = increment(1); });
        setDoc(doc(db, 'qstats', activeQuiz.id), sd, { merge: true }).catch(function(e) { console.error('Qstats error:', e); });
        if (gradable > 0) recordResult(activeQuiz.title, percent);
    }
    if (gradable > 0 && !quizRun.exam) saveQuizResult(score, gradable, percent, timeSec);
    else if (quizRun.exam) { const nn = document.getElementById('quiz-save-note'); if (nn) nn.innerText = 'امتحان تدريبي: النتيجة مش بتتسجل في الترتيب.'; }
}

// ---------- حفظ النتيجة والترتيب ----------
async function saveQuizResult(score, gradable, percent, timeSec) {
    const note = document.getElementById('quiz-save-note');
    if (!currentUser || !currentUser.uid) return;
    try {
        const ref = doc(db, 'results', activeQuiz.id + '_' + currentUser.uid);
        const old = await getDoc(ref);
        if (old.exists()) {
            const o = old.data();
            if (o.percent > percent || (o.percent === percent && o.timeSec <= timeSec)) {
                if (note) note.innerText = 'أفضل نتيجة ليك في الترتيب فضلت زي ما هي (' + o.percent + '%).';
                return;
            }
        }
        await setDoc(ref, {
            quizId: activeQuiz.id,
            quizTitle: activeQuiz.title,
            uid: currentUser.uid,
            name: currentUser.name,
            score: score,
            total: gradable,
            percent: percent,
            timeSec: timeSec,
            createdAt: Date.now()
        });
        try { localStorage.removeItem('kh_cache_lb_' + activeQuiz.id); } catch (e) {}
        if (note) note.innerText = '✅ تم حفظ نتيجتك في الترتيب.';
    } catch (e) {
        console.error('Save result error:', e);
        if (note) note.innerText = 'تعذر حفظ النتيجة في الترتيب.';
    }
}

let lbCurrent = null;

async function openLeaderboard(quizId) {
    document.getElementById('leaderboard-modal').style.display = 'flex';
    const tabs = document.getElementById('lb-tabs');
    tabs.innerHTML = '';
    document.getElementById('lb-body').innerHTML = '<p class="lb-empty">جاري التحميل...</p>';
    try { await loadQuizzes(); } catch (e) { console.error(e); }

    if (quizzes.length === 0) {
        document.getElementById('lb-body').innerHTML = '<p class="lb-empty">لا توجد اختبارات بعد.</p>';
        return;
    }
    quizzes.forEach(function(q) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lb-tab';
        b.dataset.id = q.id;
        b.textContent = q.title;
        b.addEventListener('click', function() { loadLeaderboard(q.id); });
        tabs.appendChild(b);
    });
    const first = (quizId && quizzes.some(function(q) { return q.id === quizId; })) ? quizId : quizzes[0].id;
    loadLeaderboard(first);
}

async function loadLeaderboard(id) {
    lbCurrent = id;
    document.querySelectorAll('#lb-tabs .lb-tab').forEach(function(b) {
        b.classList.toggle('active', b.dataset.id === id);
    });
    const body = document.getElementById('lb-body');
    body.innerHTML = '<p class="lb-empty">جاري التحميل...</p>';

    try {
        let rows = cacheGet('lb_' + id);
        if (!rows) {
            const snap = await getDocs(query(collection(db, 'results'), where('quizId', '==', id)));
            rows = [];
            snap.forEach(function(d) { rows.push(d.data()); });
            cacheSet('lb_' + id, rows);
        }
        if (lbCurrent !== id) return;
        rows.sort(function(a, b) { return (b.percent - a.percent) || (a.timeSec - b.timeSec); });

        if (rows.length === 0) { body.innerHTML = '<p class="lb-empty">لا توجد نتائج لهذا الاختبار بعد. كن أول المتصدرين!</p>'; return; }

        const medals = ['🥇', '🥈', '🥉'];
        let html = '<table class="lb-table"><thead><tr><th>#</th><th>الاسم</th><th>الدرجة</th><th>الوقت</th></tr></thead><tbody>';
        rows.slice(0, 20).forEach(function(r, i) {
            const me = currentUser && r.uid === currentUser.uid;
            html += '<tr class="' + (me ? 'me' : '') + '"><td>' + (medals[i] || (i + 1)) + '</td><td>' + esc(r.name) + '</td><td>' + r.percent + '%<small> (' + r.score + '/' + r.total + ')</small></td><td>' + fmt(r.timeSec * 1000) + '</td></tr>';
        });
        html += '</tbody></table>';

        const myIdx = currentUser ? rows.findIndex(function(r) { return r.uid === currentUser.uid; }) : -1;
        if (myIdx >= 20) html += '<p class="lb-mine">ترتيبك: ' + (myIdx + 1) + ' من ' + rows.length + ' (' + rows[myIdx].percent + '%)</p>';
        else if (myIdx < 0) html += '<p class="lb-mine">لسه ما حليتش الاختبار ده.</p>';
        body.innerHTML = html;
    } catch (e) {
        console.error('Leaderboard error:', e);
        body.innerHTML = '<p class="lb-empty">تعذر تحميل الترتيب الآن.</p>';
    }
}

function openAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.style.display = 'flex';
}

function openWhatsAppModal() {
    const modal = document.getElementById('whatsapp-modal');
    if (modal) modal.style.display = 'flex';
}

function closeModal(id) { 
    const m = document.getElementById(id);
    if (m) m.style.display = 'none'; 
    if (id === 'media-view-modal') { freeMedia(); const mb = document.getElementById('media-modal-body'); if (mb) mb.innerHTML = ''; }
}

// ==========================================================
//  التحديث الأخير: الميزات الجديدة
// ==========================================================
const VERIFY_FROM = Date.parse('2026-11-20T00:00:00Z'); // غيّر التاريخ ده ليوم رفع التحديث: الحسابات الأقدم منه مش بتحتاج تأكيد إيميل
const DAY = 86400000;
const $ = function(id) { return document.getElementById(id); };
const toast = function(m) { pomoToast(m); };

let profile = null;
let homeData = { announce: '', exams: [], challenge: null };
let siteDisabled = false;
let adminPeek = false;
let deferredInstall = null;
let lastShare = null;
let gsIndex = [];
let pendingName = '';
let editingQuizId = null;
let editingQuizObj = null;

function lsGet(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function uk(p) { return p + (currentUser ? currentUser.uid : ''); }
function isNew(ts) { return !!ts && (Date.now() - Number(ts)) < 3 * DAY; }
function dayId(t) { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function isAdminNow() { return !!(currentUser && currentUser.isAdmin); }
function showErr(e, what) {
    console.error(what, e);
    let m = 'تعذر ' + what + ': ' + (e && e.message ? e.message : e);
    if (e && /permission|insufficient/i.test(e.code + ' ' + e.message)) m += '\n\nالسبب غالباً قواعد Firestore ناقصة. انسخ القواعد الجديدة اللي في الشات وانشرها (Publish).';
    alert(m);
}

// ---------- نافذة عامة ----------
function genModal(title, html) {
    $('gen-title').innerText = title;
    $('gen-body').innerHTML = html;
    $('gen-modal').style.display = 'flex';
}

// ---------- الألوان (الدايرة العايمة) ----------
function hx(h) { h = h.replace('#', ''); return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)]; }
function dk(h, f) { const c = hx(h); return 'rgb(' + c.map(function(v) { return Math.round(v * (1 - f)); }).join(',') + ')'; }
function sc(h, f) { return hx(h).map(function(v) { return Math.round(v * f); }).join(','); }
function rg(h) { return hx(h).join(','); }

function P(id, name, bg, sf, acc, acc2, grad, g1, g2, on, muted) { return { id: id, name: name, bg: bg, sf: sf, acc: acc, acc2: acc2, grad: grad, g1: g1, g2: g2, on: on, muted: muted || '#cfc0e8' }; }
const PALETTES = [
    P('royal', 'ملكي', null),
    P('ocean', 'محيط', '#06182e', '#123a66', '#4fb3ff', '#bfe6ff', ['#bfe6ff', '#4fb3ff', '#2b6fd6'], '#2b7de0', '#19c3c3', '#04223f', '#b8d4ef'),
    P('emerald', 'زمرد', '#04201a', '#0f5a46', '#3ddc97', '#b8f5da', ['#b8f5da', '#3ddc97', '#13a36b'], '#13a36b', '#3ddc97', '#05261d', '#b5e5d2'),
    P('sunset', 'غروب', '#2a0f2e', '#6a2358', '#ff8a5b', '#ffd0a8', ['#ff5f9e', '#ff8a5b', '#ffc857'], '#e0457b', '#ff9a3c', '#3a0f26', '#e8c3d6'),
    P('rosegold', 'روز جولد', '#2b1018', '#6b2a3a', '#f2a0a0', '#fbd3c7', ['#fbd3c7', '#f2a0a0', '#c9707a'], '#c9536a', '#f2b07a', '#3a1220', '#ecc6c6'),
    P('silver', 'ليلي فضي', '#0d1117', '#2a3441', '#c9d6e6', '#ffffff', ['#ffffff', '#c9d6e6', '#8798ad'], '#5a6b85', '#8fa3bf', '#101722', '#aab6c6'),
    P('berry', 'توت', '#1f0a2b', '#5a1f78', '#e07aff', '#f6c9ff', ['#f6c9ff', '#e07aff', '#9a3fd4'], '#a43bd9', '#ff5fa8', '#2a0b3a', '#dcc0ec'),
    P('fire', 'ناري', '#231006', '#6e2f0c', '#ff9d2e', '#ffd9a0', ['#ffd9a0', '#ff9d2e', '#e5541b'], '#ff7a1a', '#ffb347', '#3a1604', '#e8cdb0'),
    P('navygold', 'كحلي وذهبي', '#0a1230', '#1c2f6b', '#f0bd68', '#ffe2a3', ['#ffe2a3', '#f0bd68', '#d4903a'], '#2b4bd0', '#f0bd68', '#0a1230', '#c3cbe8'),
    P('tri', 'تركواز وبنفسجي', '#0a1030', '#28308a', '#35d6d0', '#bff7f4', ['#35d6d0', '#4a7bff', '#9b5cff'], '#4a7bff', '#35d6d0', '#07102e', '#bcc6ee'),
    P('pink', 'وردي', '#2a0c1e', '#7a2556', '#ff7eb6', '#ffd1e6', ['#ffd1e6', '#ff7eb6', '#e0488a'], '#e0488a', '#ff9ac5', '#3a0c26', '#f0c4d8'),
    P('blackgold', 'أسود وذهبي', '#0b0b0b', '#2a2a2a', '#f5c542', '#ffe9a0', ['#ffe9a0', '#f5c542', '#c89212'], '#f5c542', '#8a6a10', '#1a1405', '#cfcfcf'),
    P('s-purple', 'بنفسجي', '#160a2e', '#4a2a8a', '#b57bff', '#e0c9ff', null, '#8a4dd6', '#b57bff', '#1d0b3a', '#d0c0ee'),
    P('s-blue', 'أزرق', '#06182e', '#143e7a', '#4f8cff', '#c2d8ff', null, '#2b6fd6', '#4f8cff', '#04132b', '#bccbe8'),
    P('s-green', 'أخضر', '#04201a', '#12604a', '#3ddc97', '#c2f5de', null, '#13a36b', '#3ddc97', '#05261d', '#b9e2d0'),
    P('s-red', 'أحمر', '#2a0a10', '#7a1f2e', '#ff5a6e', '#ffc2ca', null, '#d63a4e', '#ff5a6e', '#2a0a10', '#ecc0c6'),
    P('s-orange', 'برتقالي', '#231006', '#6e2f0c', '#ff9d2e', '#ffd9a0', null, '#ff7a1a', '#ff9d2e', '#3a1604', '#e8cdb0'),
    P('s-gray', 'رمادي', '#101214', '#33383f', '#aab4c0', '#e6ebf0', null, '#5a6470', '#8a94a0', '#101214', '#b8c0ca')
];
PALETTES.forEach(function(p) { if (p.acc && !p.grad) p.grad = [p.acc, p.acc]; });

function swatchBg(p) {
    if (!p.acc) return 'linear-gradient(135deg,#ffe2a3,#f0bd68 50%,#6b2fc4)';
    return p.grad[0] === p.grad[1] ? p.acc : 'linear-gradient(135deg,' + p.grad.join(',') + ')';
}

function applyPalette(id, save) {
    const p = PALETTES.find(function(x) { return x.id === id; }) || PALETTES[0];
    let st = $('pal-style');
    if (!st) { st = document.createElement('style'); st.id = 'pal-style'; document.head.appendChild(st); }
    if (!p.acc) {
        st.textContent = '';
    } else {
        const g = 'linear-gradient(135deg,' + p.grad.join(',') + ')';
        const dark = 'html[data-theme="dark"]{--bg-color:' + p.bg + ';--bg-glow-1:rgba(' + rg(p.g1) + ',.38);--bg-glow-2:rgba(' + rg(p.g2) + ',.16);' +
            '--card-bg:rgba(' + rg(p.sf) + ',.55);--card-solid:' + p.sf + ';--card-border:rgba(' + rg(p.acc) + ',.32);' +
            '--primary-gold:' + p.acc + ';--primary-gold-light:' + p.acc2 + ';--primary-hover:' + dk(p.acc, 0.15) + ';--accent-cyan:' + p.acc2 + ';' +
            '--gold-grad:' + g + ';--on-gold:' + p.on + ';--navbar-bg:rgba(' + sc(p.sf, 0.65) + ',.78);' +
            '--input-bg:rgba(' + sc(p.sf, 0.4) + ',.7);--text-muted:' + p.muted + '}';
        const light = 'html[data-theme="light"]{--bg-glow-1:rgba(' + rg(p.g1) + ',.2);--bg-glow-2:rgba(' + rg(p.acc) + ',.2);--card-border:rgba(' + rg(p.acc) + ',.4);' +
            '--primary-gold:' + dk(p.acc, 0.3) + ';--primary-gold-light:' + dk(p.acc, 0.45) + ';--primary-hover:' + dk(p.acc, 0.4) + ';--accent-cyan:' + dk(p.acc, 0.2) + ';--gold-grad:' + g + ';--on-gold:' + p.on + '}';
        st.textContent = dark + light;
    }
    lsSet('kh_palette', id);
    const fab = $('pal-fab');
    if (fab) fab.style.background = swatchBg(p);
    document.querySelectorAll('.pal-sw').forEach(function(b) { b.classList.toggle('on', b.dataset.id === p.id); });
    if (save) saveProfile({ palette: id });
}

function buildPalettePanel() {
    const box = $('pal-grid');
    if (!box || box.children.length) return;
    PALETTES.forEach(function(p) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pal-sw';
        b.dataset.id = p.id;
        b.title = p.name;
        b.style.background = swatchBg(p);
        b.onclick = function() { applyPalette(p.id, true); };
        box.appendChild(b);
    });
}

function togglePalPanel() {
    buildPalettePanel();
    $('pal-panel').classList.toggle('open');
    applyPalette(lsGet('kh_palette', 'royal'));
}

document.addEventListener('click', function(e) {
    const pn = document.getElementById('pal-panel');
    if (pn && pn.classList.contains('open') && !e.target.closest('#pal-panel') && !e.target.closest('#pal-fab') && !e.target.closest('[onclick*="togglePalPanel"]')) pn.classList.remove('open');
});

function toggleEye() {
    const on = !document.body.classList.contains('eye');
    document.body.classList.toggle('eye', on);
    lsSet('kh_eye', on);
    const b = $('eye-btn'); if (b) b.classList.toggle('on', on);
}

// ---------- الصفحة الرئيسية: إعلان / امتحانات / تحدي ----------
async function loadHome(force) {
    let d = force ? null : (function() {
        try { const o = JSON.parse(localStorage.getItem('kh_cache_home')); if (o && Date.now() - o.t < 60000) return o.d; } catch (e) {}
        return null;
    })();
    if (!d) {
        try {
            const s = await getDoc(doc(db, 'meta', 'home'));
            d = s.exists() ? s.data() : {};
            cacheSet('home', d);
        } catch (e) {
            console.error('Home error:', e);
            d = cacheStale('home') || {};
        }
    }
    homeData = { announce: d.announce || '', exams: d.exams || [], challenge: d.challenge || null };
    renderHome();
}

function renderHome() {
    const box = $('announce-box'), txt = $('announce-text');
    if (box && txt) {
        const t = (homeData.announce || '').trim();
        txt.textContent = t;
        box.style.display = t ? 'flex' : 'none';
    }
    const chips = $('exam-chips');
    if (chips) {
        const now = new Date(); now.setHours(0, 0, 0, 0);
        const items = (homeData.exams || []).map(function(x) {
            const dd = Math.round((Date.parse(x.d + 'T00:00:00') - now.getTime()) / DAY);
            return { n: x.n, dd: dd };
        }).filter(function(x) { return !isNaN(x.dd) && x.dd >= 0; }).sort(function(a, b) { return a.dd - b.dd; }).slice(0, 6);
        chips.innerHTML = items.map(function(x) {
            return '<span class="chip' + (x.dd <= 3 ? ' hot' : '') + '"><i class="fa-solid fa-hourglass-half"></i> ' + esc(x.n) + ': ' + (x.dd === 0 ? 'النهاردة!' : x.dd === 1 ? 'بكرة' : 'باقي ' + x.dd + ' يوم') + '</span>';
        }).join('');
    }
    const ch = $('challenge-box');
    if (ch) {
        const c = homeData.challenge;
        if (c && c.endsAt > Date.now()) {
            const left = Math.max(1, Math.ceil((c.endsAt - Date.now()) / DAY));
            ch.style.display = 'block';
            ch.innerHTML = '<div class="ch-title">🏆 تحدي الأسبوع</div><div class="ch-name">' + esc(c.title) + '</div><div class="ch-left">ينتهي بعد ' + left + ' يوم</div>' +
                '<div class="ch-btns"><button class="btn-submit" onclick="startChallenge()">ابدأ التحدي</button><button class="btn-track-secondary" onclick="openLeaderboard(\'' + esc(c.quizId) + '\')">المتصدرين</button></div>';
        } else {
            ch.style.display = 'none';
        }
    }
    const sk = $('streak-chip');
    if (sk) {
        if (profile && !isAdminNow() && profile.streak > 0) {
            sk.style.display = 'inline-flex';
            sk.innerHTML = '🔥 ' + profile.streak + (profile.streak === 1 ? ' يوم' : ' أيام') + ' متتالية';
        } else sk.style.display = 'none';
    }
    refreshHomeExtras();
    const dis = $('btn-disable-site');
    if (dis) dis.innerHTML = siteDisabled ? '<i class="fa-solid fa-power-off"></i> إلغاء العطل' : '<i class="fa-solid fa-ban"></i> تعطيل الموقع';
}

async function startChallenge() {
    const c = homeData.challenge;
    if (!c) return;
    try { await loadQuizzes(); } catch (e) {}
    const q = quizzes.find(function(x) { return x.id === c.quizId; });
    if (!q) { alert('الاختبار ده اتحذف.'); return; }
    openQuizStart(q);
}

async function patchHome(patch) {
    try {
        await setDoc(doc(db, 'meta', 'home'), patch, { merge: true });
        try { localStorage.removeItem('kh_cache_home'); } catch (e) {}
        await loadHome(true);
        return true;
    } catch (e) {
        showErr(e, 'الحفظ');
        return false;
    }
}

function openAnnounceModal() {
    $('announce-input').value = homeData.announce || '';
    $('announce-modal').style.display = 'flex';
}

async function saveAnnouncement() {
    const text = $('announce-input').value.trim();
    if (await patchHome({ announce: text })) closeModal('announce-modal');
}

function openExamsAdmin() {
    const lines = (homeData.exams || []).map(function(x) { return x.n + ' | ' + x.d; }).join('\n');
    genModal('مواعيد الامتحانات (العدّاد التنازلي)',
        '<p class="gen-note">اكتب كل امتحان في سطر بالشكل: اسم المادة | التاريخ (سنة-شهر-يوم). مثال:<br><span dir="ltr">محاسبة | 2026-12-20</span></p>' +
        '<textarea id="exams-input" rows="6">' + esc(lines) + '</textarea>' +
        '<button class="btn-submit" style="margin-top:.6rem" onclick="saveExams()">حفظ</button>');
}

async function saveExams() {
    const out = [];
    $('exams-input').value.split('\n').forEach(function(l) {
        const p = l.split('|');
        if (p.length < 2) return;
        const d = p[1].trim().replace(/[٠-٩]/g, function(c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); });
        if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(d)) {
            const a = d.split('-');
            out.push({ n: p[0].trim(), d: a[0] + '-' + ('0' + a[1]).slice(-2) + '-' + ('0' + a[2]).slice(-2) });
        }
    });
    if (await patchHome({ exams: out })) { closeModal('gen-modal'); toast('تم حفظ المواعيد ✅'); }
}

async function openChallengeAdmin() {
    try { await loadQuizzes(); } catch (e) {}
    const c = homeData.challenge;
    genModal('تحدي الأسبوع',
        '<div class="form-group"><label>اختر الاختبار</label><select id="ch-quiz">' + quizzes.map(function(q) { return '<option value="' + esc(q.id) + '">' + esc(q.title) + '</option>'; }).join('') + '</select></div>' +
        '<div class="form-group"><label>مدة التحدي بالأيام</label><input type="number" id="ch-days" min="1" value="7"></div>' +
        '<button class="btn-submit" onclick="saveChallenge()">بدء التحدي</button>' +
        (c ? '<button class="btn-track-secondary" style="width:100%;margin-top:.6rem" onclick="clearChallenge()">إلغاء التحدي الحالي</button>' : ''));
}

async function saveChallenge() {
    const id = $('ch-quiz').value;
    const q = quizzes.find(function(x) { return x.id === id; });
    if (!q) return;
    const days = Math.max(1, parseInt($('ch-days').value, 10) || 7);
    if (await patchHome({ challenge: { quizId: id, title: q.title, endsAt: Date.now() + days * DAY } })) { closeModal('gen-modal'); toast('بدأ التحدي 🏆'); }
}

async function clearChallenge() {
    if (await patchHome({ challenge: null })) closeModal('gen-modal');
}

// ---------- تعطيل الموقع ----------
function applySiteLock() {
    const lock = $('site-lock');
    if (!lock) return;
    const show = siteDisabled && !isAdminNow() && !(adminPeek && !currentUser);
    lock.style.display = show ? 'flex' : 'none';
    renderHome();
}

function lockPeek() {
    adminPeek = true;
    applySiteLock();
    openAuthModal();
}

async function toggleSiteDisabled() {
    const next = !siteDisabled;
    if (!confirm(next ? 'متأكد إنك عايز تعطل الموقع؟ الطلاب هيشوفوا رسالة "الموقع معطل" لحد ما تلغي العطل.' : 'إلغاء العطل وفتح الموقع للطلاب؟')) return;
    try {
        await setDoc(doc(db, 'meta', 'site'), { disabled: next, at: Date.now() });
    } catch (e) { showErr(e, 'تغيير حالة الموقع'); }
}

try {
    onSnapshot(doc(db, 'meta', 'site'), function(s) {
        siteDisabled = !!(s.exists() && s.data().disabled);
        applySiteLock();
    }, function(e) { console.error('Site doc error:', e); });
} catch (e) { console.error(e); }

// ---------- الحساب والملف الشخصي ----------
function defaultProfile() {
    return { name: currentUser ? currentUser.name : '', email: currentUser ? (currentUser.email || '') : '', createdAt: Date.now(), palette: lsGet('kh_palette', 'royal'), streak: 0, best: 0, lastDay: '', badges: [], stats: { quizzes: 0, sum: 0, excellent: 0, bestQ: null, worstQ: null } };
}

function saveProfile(patch) {
    if (!profile) return;
    Object.assign(profile, patch);
    if (!currentUser || currentUser.isAdmin) return;
    setDoc(doc(db, 'users', currentUser.uid), patch, { merge: true }).catch(function(e) { console.error('Profile save error:', e); });
}

async function initProfile() {
    applyPalette(lsGet('kh_palette', 'royal'));
    if (!currentUser) return;
    if (currentUser.isAdmin) { profile = defaultProfile(); renderHome(); loadAdminCount(); return; }
    await checkBan();
    if (!currentUser) return;
    try {
        const ref = doc(db, 'users', currentUser.uid);
        const s = await getDoc(ref);
        if (s.exists()) {
            profile = Object.assign(defaultProfile(), s.data());
            if (!profile.stats) profile.stats = defaultProfile().stats;
        } else {
            profile = defaultProfile();
            await setDoc(ref, profile);
        }
    } catch (e) {
        console.error('Profile error:', e);
        profile = profile || defaultProfile();
    }
    if (profile.palette) applyPalette(profile.palette);
    if (!profile.email && currentUser && currentUser.email) saveProfile({ email: currentUser.email });
    const today = dayId(Date.now());
    if (profile.lastDay !== today) {
        const streak = profile.lastDay === dayId(Date.now() - DAY) ? (profile.streak || 0) + 1 : 1;
        saveProfile({ streak: streak, best: Math.max(profile.best || 0, streak), lastDay: today });
    }
    checkBadges();
    renderHome();
}

const BADGES = [
    { id: 'first', ic: '🎯', n: 'أول اختبار', d: 'حل أول اختبار', ok: function(p) { return p.stats.quizzes >= 1; } },
    { id: 'q5', ic: '📚', n: 'مجتهد', d: 'حل 5 اختبارات', ok: function(p) { return p.stats.quizzes >= 5; } },
    { id: 'ex', ic: '🌟', n: 'ممتاز', d: 'درجة 90% أو أكتر', ok: function(p) { return p.stats.excellent >= 1; } },
    { id: 'ex3', ic: '🏆', n: 'نجم الامتياز', d: '3 مرات ممتاز', ok: function(p) { return p.stats.excellent >= 3; } },
    { id: 's3', ic: '🔥', n: '3 أيام', d: '3 أيام متتالية', ok: function(p) { return (p.best || 0) >= 3; } },
    { id: 's7', ic: '⚡', n: 'أسبوع كامل', d: '7 أيام متتالية', ok: function(p) { return (p.best || 0) >= 7; } },
    { id: 's30', ic: '👑', n: 'شهر كامل', d: '30 يوم متتالي', ok: function(p) { return (p.best || 0) >= 30; } },
    { id: 'st5', ic: '✅', n: 'بداية المذاكرة', d: 'ذاكرت 5 محاضرات', ok: function() { return getStudied().length >= 5; } },
    { id: 'st20', ic: '🎓', n: 'مذاكر شاطر', d: 'ذاكرت 20 محاضرة', ok: function() { return getStudied().length >= 20; } }
];

function checkBadges() {
    if (!profile || isAdminNow()) return;
    const have = (profile.badges || []).slice();
    const nw = [];
    BADGES.forEach(function(b) { if (have.indexOf(b.id) === -1 && b.ok(profile)) { have.push(b.id); nw.push(b); } });
    if (nw.length) {
        saveProfile({ badges: have });
        toast('🏅 وسام جديد: ' + nw.map(function(b) { return b.n; }).join('، '));
    }
}

function recordResult(title, percent) {
    if (!profile || isAdminNow()) return;
    const s = Object.assign({ quizzes: 0, sum: 0, excellent: 0, bestQ: null, worstQ: null }, profile.stats || {});
    s.quizzes++; s.sum += percent;
    if (percent >= 90) s.excellent++;
    if (!s.bestQ || percent > s.bestQ.p) s.bestQ = { t: title, p: percent };
    if (!s.worstQ || percent < s.worstQ.p) s.worstQ = { t: title, p: percent };
    saveProfile({ stats: s });
    checkBadges();
}

function renderAccount() {
    const el = $('account-body');
    if (!el || !currentUser) return;
    if (currentUser.isAdmin) {
        el.innerHTML = '<div class="acc-card"><h3>👑 حساب الأدمن</h3><p class="gen-note">' + esc(currentUser.email) + '</p></div>' + accountExtras();
        return;
    }
    const s = (profile && profile.stats) || { quizzes: 0, sum: 0, excellent: 0 };
    const avg = s.quizzes ? Math.round(s.sum / s.quizzes) : 0;
    const have = (profile && profile.badges) || [];
    let h = '<div class="acc-card"><h3>👤 بياناتي</h3><div class="form-group"><label>الاسم (بيظهر في الترتيب)</label><input type="text" id="acc-name" value="' + esc(currentUser.name) + '"></div>' +
        '<button class="btn-submit" onclick="changeName()">حفظ الاسم</button><p class="gen-note" style="margin-top:.5rem">' + esc(currentUser.email) + '</p></div>';
    h += '<div class="acc-card"><h3>📊 مستواي</h3><div class="acc-stats">' +
        '<div><b>' + s.quizzes + '</b><span>اختبار اتحل</span></div><div><b>' + avg + '%</b><span>متوسط الدرجات</span></div>' +
        '<div><b>' + (profile ? profile.streak || 0 : 0) + '🔥</b><span>أيام متتالية</span></div><div><b>' + (profile ? profile.best || 0 : 0) + '</b><span>أطول سلسلة</span></div>' +
        '<div><b>' + getStudied().length + '</b><span>محاضرة ذاكرتها</span></div><div><b>' + s.excellent + '</b><span>مرات ممتاز</span></div></div>';
    if (s.bestQ) h += '<p class="acc-line">💪 أقوى اختبار: <b>' + esc(s.bestQ.t) + '</b> (' + s.bestQ.p + '%)</p>';
    if (s.worstQ && s.quizzes > 1) h += '<p class="acc-line">🎯 محتاج مراجعة: <b>' + esc(s.worstQ.t) + '</b> (' + s.worstQ.p + '%)</p>';
    h += '</div><div class="acc-card"><h3>🏅 أوسمتي</h3><div class="badges-grid">' + BADGES.map(function(b) {
        return '<div class="badge-item' + (have.indexOf(b.id) !== -1 ? ' got' : '') + '"><span class="bi">' + b.ic + '</span><b>' + b.n + '</b><small>' + b.d + '</small></div>';
    }).join('') + '</div></div>';
    el.innerHTML = h + accountExtras();
}

// ---------- تغيير كلمة المرور ----------
function openChangePassword() {
    if (!currentUser) return;
    genModal('🔑 تغيير كلمة المرور',
        '<input type="password" id="cp-old" class="sm-in" placeholder="كلمة المرور الحالية" autocomplete="current-password">' +
        '<input type="password" id="cp-new" class="sm-in" placeholder="كلمة المرور الجديدة (6 أحرف أو أرقام على الأقل)" autocomplete="new-password" style="margin-top:.5rem">' +
        '<input type="password" id="cp-new2" class="sm-in" placeholder="تأكيد كلمة المرور الجديدة" autocomplete="new-password" style="margin-top:.5rem">' +
        '<p id="cp-msg" class="gen-note" style="min-height:1.2rem;margin-top:.4rem"></p>' +
        '<button class="btn-submit" id="cp-save" style="margin-top:.4rem" onclick="doChangePassword()">تغيير كلمة المرور</button>');
}

let cpBusy = false;
async function doChangePassword() {
    if (cpBusy) return;
    const msg = function(t, ok) { const m = $('cp-msg'); m.innerText = t; m.style.color = ok ? '#7be0a0' : '#ff9b9b'; };
    const oldP = $('cp-old').value, n1 = $('cp-new').value, n2 = $('cp-new2').value;
    const u = auth.currentUser;
    if (!u || !u.email) { msg('سجّل الدخول الأول.', false); return; }
    if (!oldP) { msg('اكتب كلمة المرور الحالية.', false); return; }
    if (n1.length < 6) { msg('كلمة المرور الجديدة لازم 6 أحرف أو أرقام على الأقل.', false); return; }
    if (n1 !== n2) { msg('تأكيد كلمة المرور مش مطابق.', false); return; }
    if (n1 === oldP) { msg('كلمة المرور الجديدة لازم تختلف عن الحالية.', false); return; }
    cpBusy = true;
    const b = $('cp-save'); b.disabled = true; b.innerText = 'جاري التغيير...';
    try {
        await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, oldP));
        await updatePassword(u, n1);
        $('cp-old').value = ''; $('cp-new').value = ''; $('cp-new2').value = '';
        msg('تم تغيير كلمة المرور بنجاح ✅ استخدم الجديدة في الدخول من دلوقتي.', true);
        toast('تم تغيير كلمة المرور ✅');
    } catch (e) {
        const wrong = e && (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential');
        msg(wrong ? 'كلمة المرور الحالية غلط.' : authErrorText(e), false);
    }
    cpBusy = false;
    b.disabled = false; b.innerText = 'تغيير كلمة المرور';
}
window.openChangePassword = openChangePassword;
window.doChangePassword = doChangePassword;

function accountExtras() {
    return '<div class="acc-card"><h3>🎨 المظهر</h3><div class="acc-btns"><button class="btn-track-secondary" onclick="togglePalPanel()">اختيار الألوان</button>' +
        '<button class="btn-track-secondary" onclick="toggleEye()">👁 وضع راحة للعين</button>' +
        '<button class="btn-track-secondary" onclick="openChangePassword()">🔑 تغيير كلمة المرور</button>' +
        (!isStandalone() ? '<button class="btn-track-secondary" onclick="installNow()">📲 تثبيت الموقع كتطبيق</button>' : '') +
        '<button class="btn-track-secondary" onclick="logout()">تسجيل الخروج</button></div></div>';
}

async function changeName() {
    const n = $('acc-name').value.trim().replace(/\s+/g, ' ');
    if (n.length < 3) { alert('الاسم لازم 3 أحرف على الأقل'); return; }
    try {
        await updateProfile(auth.currentUser, { displayName: n });
        currentUser.name = n;
        saveProfile({ name: n });
        updateUIForAuth();
        toast('تم تغيير الاسم ✅ (النتائج القديمة بتفضل بالاسم القديم لحد أول محاولة جديدة)');
    } catch (e) { showErr(e, 'تغيير الاسم'); }
}

// ---------- تثبيت الموقع كتطبيق (أندرويد + آيفون) ----------
function isStandalone() {
    try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) { return false; }
}
function instPlatform() {
    const ua = navigator.userAgent || '';
    if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/android/i.test(ua)) return 'android';
    return 'desktop';
}
function renderInstallCard() {
    const c = $('install-card'), q = $('btn-install-quick');
    const mobile = instPlatform() !== 'desktop';
    const can = !!currentUser && !currentUser.isStoryEditor && !isStandalone() && (mobile || !!deferredInstall);
    if (q) q.style.display = can ? 'inline-flex' : 'none';
    if (!c) return;
    const off = lsGet('kh_inst_off', 0);
    if (!can || (Date.now() - off) < 3 * DAY) { c.style.display = 'none'; return; }
    c.innerHTML = '<img src="icon-192.png" alt="" width="52" height="52"><div class="ic-txt"><b>ثبّت الخلاصة كتطبيق على موبايلك</b><span>يفتح أسرع وبشكل كامل زي أي تطبيق</span></div>' +
        '<div class="ic-btns"><button class="btn-submit ic-go" onclick="installNow()">تثبيت</button><button class="ic-no" onclick="dismissInstall()">مش دلوقتي</button></div>';
    c.style.display = 'flex';
}
function dismissInstall() {
    try { localStorage.setItem('kh_inst_off', JSON.stringify(Date.now())); } catch (e) {}
    const c = $('install-card'); if (c) c.style.display = 'none';
}
async function installNow() {
    if (deferredInstall) {
        const ev = deferredInstall;
        deferredInstall = null;
        try {
            ev.prompt();
            const r = await ev.userChoice;
            if (r && r.outcome === 'accepted') toast('جاري تثبيت التطبيق ✅');
        } catch (e) { showInstallHelp(); }
        renderInstallCard();
        return;
    }
    showInstallHelp();
}
function showInstallHelp() {
    const pf = instPlatform();
    let h = '';
    if (pf === 'ios') {
        h = '<p class="gen-note">على الآيفون التثبيت بيتم يدوي من المتصفح، وبياخد 10 ثواني:</p><ol class="inst-steps">' +
            '<li>افتح الموقع من متصفح <b>Safari</b> (لو أنت في متصفح تاني، انسخ الرابط وافتحه في Safari).</li>' +
            '<li>اضغط زرار <b>المشاركة</b> <span class="inst-ic">⬆️</span> (المربع اللي فيه سهم لفوق) في الشريط اللي تحت.</li>' +
            '<li>اسحب القايمة لتحت واختار <b>إضافة إلى الشاشة الرئيسية</b> (Add to Home Screen).</li>' +
            '<li>اضغط <b>إضافة</b> فوق على اليمين. هتلاقي أيقونة الخلاصة على شاشة موبايلك.</li></ol>' +
            '<p class="gen-note">لو بتستخدم Chrome على الآيفون: اضغط زرار المشاركة جنب شريط العنوان واختار "إضافة إلى الشاشة الرئيسية".</p>';
    } else if (pf === 'android') {
        h = '<p class="gen-note">التثبيت على الأندرويد بياخد 10 ثواني:</p><ol class="inst-steps">' +
            '<li>اضغط على <b>⋮</b> (النقط التلاتة) في المتصفح.</li>' +
            '<li>اختار <b>تثبيت التطبيق</b> أو <b>إضافة إلى الشاشة الرئيسية</b> (Install app / Add to Home screen).</li>' +
            '<li>اضغط <b>تثبيت</b> أو <b>إضافة</b>. هتلاقي أيقونة الخلاصة بين تطبيقاتك.</li></ol>' +
            '<p class="gen-note">لو الخيار مش ظاهر، افتح الموقع من <b>Chrome</b> وجرّب تاني.</p>';
    } else {
        h = '<p class="gen-note">من متصفح Chrome أو Edge على الكمبيوتر: دوس على أيقونة التثبيت في شريط العنوان (جنب النجمة)، أو القايمة ⋮ ثم "تثبيت الخلاصة".</p>';
    }
    h += '<button class="btn-track-secondary" style="width:100%; margin-top:0.6rem;" onclick="copySiteLink()">📋 نسخ رابط الموقع</button>';
    genModal('📲 تثبيت الموقع كتطبيق', h);
}
function copySiteLink() {
    const u = location.href.split('#')[0].split('?')[0];
    const done = function() { toast('اتنسخ الرابط ✅'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, function() { prompt('انسخ الرابط:', u); });
    else prompt('انسخ الرابط:', u);
}
function installApp() { return installNow(); }
(function(){ var lb = document.getElementById('lang-btn'); if (lb && window.KH_LANG === 'en') lb.innerText = 'ع'; })();
window.addEventListener('beforeinstallprompt', function(e) { e.preventDefault(); deferredInstall = e; renderInstallCard(); });
window.addEventListener('appinstalled', function() { deferredInstall = null; renderInstallCard(); toast('اتثبت التطبيق ✅'); });
window.installNow = installNow;
window.dismissInstall = dismissInstall;
window.copySiteLink = copySiteLink;

// ---------- تأكيد الإيميل ----------
const EMAIL_VERIFY_REQUIRED = false; // الرسايل كانت مبتوصلش للطلاب فقفلنا الشرط
function needsVerify(user) {
    if (!EMAIL_VERIFY_REQUIRED) return false;
    const email = (user.email || '').toLowerCase();
    if (ADMIN_EMAILS.indexOf(email) !== -1 || STORY_EDITORS.indexOf(email) !== -1) return false;
    if (user.emailVerified) return false;
    const ct = Date.parse(user.metadata && user.metadata.creationTime) || 0;
    return ct >= VERIFY_FROM;
}

function showVerifyModal(email) {
    $('verify-email').innerText = email || '';
    $('verify-msg').innerText = '';
    $('verify-modal').style.display = 'flex';
}

async function resendVerify() {
    try {
        await sendEmailVerification(auth.currentUser);
        $('verify-msg').innerText = 'تم إرسال رسالة التأكيد تاني (راجع الـ Spam كمان).';
    } catch (e) { $('verify-msg').innerText = authErrorText(e); }
}

async function verifyDone() {
    try {
        await auth.currentUser.reload();
        if (auth.currentUser.emailVerified) {
            $('verify-modal').style.display = 'none';
            applyUser(auth.currentUser);
            initProfile();
            showPage('home');
            showVerse(true);
        } else {
            $('verify-msg').innerText = 'لسه الإيميل ما اتأكدش. افتح الرسالة واضغط على الرابط الأول.';
        }
    } catch (e) { $('verify-msg').innerText = authErrorText(e); }
}

// ---------- مهم للامتحان / جديد ----------
async function toggleImportant(e, kind, id) {
    e.stopPropagation();
    const list = kind === 'lec' ? lectures : quizzes;
    const it = list.find(function(x) { return String(x.id) === String(id); });
    if (!it) return;
    const v = !it.important;
    try {
        await setDoc(doc(db, kind === 'lec' ? 'lectures' : 'quizzes', String(id)), { important: v }, { merge: true });
        it.important = v;
        if (kind === 'lec') { cacheSet('lec_' + currentSubjectId, lectures); renderLectures(); }
        else { cacheSet('quizzes', quizzes); renderQuizzes(); }
    } catch (err) { showErr(err, 'التعديل'); }
}

function badgesHtml(it) {
    return (isNew(it.createdAt || it.id) ? '<span class="tag-new">🆕 جديد</span>' : '') + (it.important ? '<span class="tag-imp">⭐ مهم للامتحان</span>' : '');
}

// ---------- تعديل الاختبار ----------
function editQuiz(e, id) {
    e.stopPropagation();
    const q = quizzes.find(function(x) { return String(x.id) === String(id); });
    if (!q) return;
    openAddQuizModal(q);
}

// ---------- الأسئلة المميزة + الإبلاغ ----------
function starsGet() { return lsGet(uk('kh_stars_'), {}); }
function starKey(q) { return (q.qz || activeQuiz.id) + '_' + q.id; }

function qAnswerText(q, quiz) {
    const t = qType(quiz || activeQuiz || {}, q);
    if (t === 'mcq') return (q.options || [])[parseInt(q.correct, 10) - 1] || '';
    return q.correct || '';
}

function toggleStar(idx) {
    const q = quizRun.questions[idx];
    const all = starsGet();
    const k = starKey(q);
    if (all[k]) delete all[k];
    else all[k] = { q: q.text, a: qAnswerText(q), t: q.qt || activeQuiz.title };
    lsSet(uk('kh_stars_'), all);
    const b = document.getElementById('star-' + idx);
    if (b) b.classList.toggle('on', !!all[k]);
    toast(all[k] ? '⭐ اتضاف لأسئلتك المميزة' : 'اتشال من المميزة');
}

async function reportQuestion(idx) {
    const q = quizRun.questions[idx];
    const note = prompt('اكتب المشكلة في السؤال (مثلاً: الإجابة غلط أو السؤال ناقص):', '');
    if (note === null) return;
    const qz = q.qz || activeQuiz.id;
    try {
        await setDoc(doc(db, 'reports', qz + '_' + q.id + '_' + currentUser.uid), {
            quizId: qz, quizTitle: q.qt || activeQuiz.title, qid: q.id, text: q.text, note: note.trim(),
            uid: currentUser.uid, name: currentUser.name, at: Date.now()
        });
        toast('وصل بلاغك للأدمن 🙏');
    } catch (e) { showErr(e, 'إرسال البلاغ'); }
}

async function openReportsAdmin() {
    genModal('بلاغات الأسئلة', '<p class="gen-note">جاري التحميل...</p>');
    try {
        const snap = await getDocs(collection(db, 'reports'));
        const rows = [];
        snap.forEach(function(d) { rows.push(Object.assign({ id: d.id }, d.data())); });
        rows.sort(function(a, b) { return b.at - a.at; });
        if (!rows.length) { $('gen-body').innerHTML = '<p class="gen-note">مفيش بلاغات 🎉</p>'; return; }
        $('gen-body').innerHTML = rows.map(function(r) {
            return '<div class="rep-item"><b>' + esc(r.quizTitle) + '</b><p>' + esc(r.text) + '</p><p class="rep-note">' + (r.note ? '💬 ' + esc(r.note) : '(بدون تعليق)') + ' — ' + esc(r.name) + '</p>' +
                '<div class="acc-btns"><button class="btn-track-secondary" data-edit="' + esc(r.quizId) + '">تعديل الاختبار</button><button class="btn-track-secondary" data-del="' + esc(r.id) + '">حذف البلاغ</button></div></div>';
        }).join('');
        $('gen-body').querySelectorAll('[data-del]').forEach(function(b) {
            b.onclick = async function() {
                try { await deleteDoc(doc(db, 'reports', b.dataset.del)); b.closest('.rep-item').remove(); } catch (e) { showErr(e, 'الحذف'); }
            };
        });
        $('gen-body').querySelectorAll('[data-edit]').forEach(function(b) {
            b.onclick = async function() {
                try { await loadQuizzes(true); } catch (e) {}
                const q = quizzes.find(function(x) { return x.id === b.dataset.edit; });
                if (q) { closeModal('gen-modal'); openAddQuizModal(q); } else alert('الاختبار ده اتحذف.');
            };
        });
    } catch (e) { $('gen-body').innerHTML = '<p class="gen-note">تعذر التحميل: ' + esc(e.message) + '</p>'; }
}

// ---------- نسخة احتياطية ----------
async function downloadBackup() {
    toast('جاري تجهيز النسخة الاحتياطية...');
    try {
        const out = { app: 'alkholasa', at: new Date().toISOString() };
        const cols = ['subjects', 'lectures', 'quizzes', 'meta'];
        for (let i = 0; i < cols.length; i++) {
            const snap = await getDocs(collection(db, cols[i]));
            out[cols[i]] = [];
            snap.forEach(function(d) { out[cols[i]].push(Object.assign({ id: d.id }, d.data())); });
        }
        const blob = new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'alkholasa-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        toast('تم تنزيل النسخة الاحتياطية ✅');
    } catch (e) { showErr(e, 'النسخ الاحتياطي'); }
}

// ---------- عدد المسجلين + لوحة الإحصائيات (للأدمن) ----------
async function loadAdminCount() {
    const el = $('admin-users-count');
    if (!el || !isAdminNow()) return;
    let n = cacheGet('ucount');
    if (n === null) {
        try { const r = await getCountFromServer(collection(db, 'users')); n = r.data().count; cacheSet('ucount', n); }
        catch (e) { console.error(e); n = cacheStale('ucount'); }
    }
    el.innerText = n === null ? '—' : n;
}

async function openAdminStats() {
    genModal('إحصائيات الموقع', '<p class="gen-note">جاري الحساب...</p>');
    try {
        await loadQuizzes(true);
        const cnt = async function(c) { try { return (await getCountFromServer(collection(db, c))).data().count; } catch (e) { return '—'; } };
        const users = await cnt('users'), results = await cnt('results'), reps = await cnt('reports');
        const rows = [];
        for (let i = 0; i < quizzes.length; i++) {
            const qz = quizzes[i];
            try {
                const s = await getDoc(doc(db, 'qstats', qz.id));
                if (!s.exists()) continue;
                const d = s.data();
                (qz.questions || []).forEach(function(q) {
                    const t = d['t' + q.id] || 0, w = d['w' + q.id] || 0;
                    if (t >= 3) rows.push({ txt: q.text, quiz: qz.title, t: t, w: w, r: w / t });
                });
            } catch (e) {}
        }
        rows.sort(function(a, b) { return b.r - a.r; });
        let h = '<div class="acc-stats"><div><b>' + users + '</b><span>طالب مسجل</span></div><div><b>' + results + '</b><span>نتيجة محفوظة</span></div>' +
            '<div><b>' + quizzes.length + '</b><span>اختبار</span></div><div><b>' + subjects.length + '</b><span>مادة</span></div>' +
            '<div><b>' + (lecturesCount === null ? '—' : lecturesCount) + '</b><span>محاضرة</span></div><div><b>' + reps + '</b><span>بلاغ</span></div></div>';
        h += '<h4 style="margin:1rem 0 .5rem;color:var(--primary-gold)">أصعب الأسئلة (أعلى نسبة غلط)</h4>';
        h += rows.length ? rows.slice(0, 10).map(function(r) {
            return '<div class="rep-item"><p>' + esc(r.txt) + '</p><p class="rep-note">' + esc(r.quiz) + ' — غلط ' + Math.round(r.r * 100) + '% (' + r.w + ' من ' + r.t + ')</p></div>';
        }).join('') : '<p class="gen-note">لسه مفيش بيانات كفاية (محتاج 3 محاولات على السؤال).</p>';
        $('gen-body').innerHTML = h;
    } catch (e) { $('gen-body').innerHTML = '<p class="gen-note">تعذر الحساب: ' + esc(e.message) + '</p>'; }
}

// ---------- فهرس البحث العام ----------
async function rebuildIndex() {
    if (!isAdminNow()) return;
    try {
        const snap = await getDocs(collection(db, 'lectures'));
        const l = [];
        snap.forEach(function(d) {
            const x = d.data();
            const c = Number(x.createdAt) || Number(d.id) || 0;
            l.push({ i: d.id, s: String(x.subjectId), t: x.title || '', o: typeof x.order === 'number' ? x.order : c, c: c });
        });
        const q = [];
        const qsnap = await getDocs(collection(db, 'quizzes'));
        qsnap.forEach(function(d) { const x = d.data(); q.push({ i: d.id, t: x.title || '', c: Number(x.createdAt) || Number(d.id) || 0 }); });
        await setDoc(doc(db, 'meta', 'index'), { l: l, q: q, at: Date.now() });
        cacheSet('index', l);
        cacheSet('indexq', q);
    } catch (e) { console.error('Index error:', e); }
}

async function loadIndex() { return (await loadIndexAll()).l; }

function openSearch() {
    if (!currentUser) { openAuthModal(); return; }
    genModal('بحث في الموقع', '<input type="search" id="gs-input" class="search-box" placeholder="🔍 ابحث عن مادة أو محاضرة..." autocomplete="off"><div id="gs-res"></div>');
    const inp = $('gs-input');
    inp.addEventListener('input', runSearch);
    inp.focus();
    loadIndex().then(function(l) { gsIndex = l; runSearch(); });
}

function runSearch() {
    const q = normAr($('gs-input').value);
    const res = $('gs-res');
    if (!q) { res.innerHTML = ''; return; }
    const subs = subjects.filter(function(s) { return normAr(s.name).indexOf(q) !== -1; }).slice(0, 8);
    const lecs = gsIndex.filter(function(x) { return normAr(x.t).indexOf(q) !== -1; }).slice(0, 20);
    let h = '';
    subs.forEach(function(s) { h += '<button class="gs-item" data-s="' + esc(s.id) + '"><i class="fa-solid fa-book-bookmark"></i> ' + esc(s.name) + '<small>' + esc(s.track) + '</small></button>'; });
    lecs.forEach(function(x) {
        const s = subjects.find(function(z) { return String(z.id) === x.s; });
        if (s) h += '<button class="gs-item" data-s="' + esc(s.id) + '" data-l="' + esc(x.i) + '"><i class="fa-solid fa-file-lines"></i> ' + esc(x.t) + '<small>' + esc(s.name) + '</small></button>';
    });
    res.innerHTML = h || '<p class="gen-note">مفيش نتائج.</p>';
    res.querySelectorAll('.gs-item').forEach(function(b) { b.onclick = function() { openLectureById(b.dataset.s, b.dataset.l); }; });
}

async function openLectureById(sid, lid) {
    const sub = subjects.find(function(s) { return String(s.id) === String(sid); });
    if (!sub) { alert('المادة مش موجودة.'); return; }
    closeModal('gen-modal');
    currentTrack = sub.track;
    await openSubjectDetail(sub);
    if (lid) {
        const lec = lectures.find(function(l) { return String(l.id) === String(lid); });
        if (lec) openLectureDetail(lec);
    }
}

// ---------- المفضلة والملاحظات ووضع القراءة ----------
function favsGet() { return lsGet(uk('kh_favs_'), []); }
function isFav(id) { return favsGet().some(function(f) { return String(f.id) === String(id); }); }
function toggleFav(id) {
    let list = favsGet();
    const lec = currentMediaData;
    if (isFav(id)) list = list.filter(function(f) { return String(f.id) !== String(id); });
    else list.push({ id: String(id), sid: String(currentSubjectId), title: lec ? lec.title : '' });
    lsSet(uk('kh_favs_'), list);
    const b = $('fav-btn');
    if (b) { const on = isFav(id); b.classList.toggle('on', on); b.innerHTML = on ? '❤️ في المفضلة' : '🤍 أضف للمفضلة'; }
}

function notesGet() { return lsGet(uk('kh_notes_'), {}); }
let noteTimer = null;
function noteChanged(id) {
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function() {
        const all = notesGet();
        const t = $('lec-note').value;
        if (t.trim()) all[id] = { t: t, title: currentMediaData ? currentMediaData.title : '', sid: String(currentSubjectId) };
        else delete all[id];
        lsSet(uk('kh_notes_'), all);
    }, 400);
}

function lectureExtrasHtml(lec) {
    if (!currentUser || currentUser.isAdmin) return '';
    const on = isFav(lec.id);
    const n = notesGet()[lec.id];
    return '<div class="lec-tools"><button id="fav-btn" class="studied-btn' + (on ? ' on' : '') + '" onclick="toggleFav(\'' + lec.id + '\')">' + (on ? '❤️ في المفضلة' : '🤍 أضف للمفضلة') + '</button>' +
        '<button id="eye-btn" class="studied-btn' + (document.body.classList.contains('eye') ? ' on' : '') + '" onclick="toggleEye()">👁 راحة للعين</button></div>' +
        '<div class="note-box"><label>📝 ملاحظاتي على المحاضرة (بتتحفظ على جهازك)</label><textarea id="lec-note" rows="3" placeholder="اكتب ملاحظاتك هنا..." oninput="noteChanged(\'' + lec.id + '\')">' + esc(n ? n.t : '') + '</textarea></div>';
}

let mediaZoom = 1;
function zoomMedia(d) {
    mediaZoom = Math.min(2.5, Math.max(0.6, mediaZoom + d));
    $('media-modal-body').style.setProperty('--mz', mediaZoom);
}

// ---------- أدواتي ----------
let toolsTab = 'stars';
function renderTools(tab) {
    if (tab) toolsTab = tab;
    document.querySelectorAll('#tools-tabs button').forEach(function(b) { b.classList.toggle('active', b.dataset.t === toolsTab); });
    const el = $('tools-body');
    if (!el) return;
    let h = '';
    if (toolsTab === 'stars') {
        const st = starsGet(), keys = Object.keys(st);
        h = keys.length ? '<button class="btn-submit" style="margin-bottom:.8rem" onclick="flashFromStars()">🃏 راجعهم بالبطاقات</button>' + keys.map(function(k) {
            return '<div class="rep-item"><p>' + esc(st[k].q) + '</p><p class="rep-note">✔ ' + esc(st[k].a || '—') + ' — ' + esc(st[k].t) + '</p><button class="btn-track-secondary" data-rm="' + esc(k) + '">إزالة</button></div>';
        }).join('') : '<p class="gen-note">مفيش أسئلة مميزة. اضغط ⭐ على أي سؤال وأنت بتحل.</p>';
    } else if (toolsTab === 'notes') {
        const n = notesGet(), keys = Object.keys(n);
        h = keys.length ? keys.map(function(k) {
            return '<div class="rep-item"><b>' + esc(n[k].title) + '</b><p>' + esc(n[k].t) + '</p><button class="btn-track-secondary" data-open="' + esc(k) + '" data-s="' + esc(n[k].sid) + '">فتح المحاضرة</button></div>';
        }).join('') : '<p class="gen-note">لسه ما كتبتش ملاحظات.</p>';
    } else {
        const f = favsGet();
        h = f.length ? f.map(function(x) {
            return '<div class="rep-item"><b>' + esc(x.title) + '</b><div class="acc-btns"><button class="btn-track-secondary" data-open="' + esc(x.id) + '" data-s="' + esc(x.sid) + '">فتح</button></div></div>';
        }).join('') : '<p class="gen-note">مفيش محاضرات في المفضلة.</p>';
    }
    el.innerHTML = h;
    el.querySelectorAll('[data-rm]').forEach(function(b) {
        b.onclick = function() { const st = starsGet(); delete st[b.dataset.rm]; lsSet(uk('kh_stars_'), st); renderTools(); };
    });
    el.querySelectorAll('[data-open]').forEach(function(b) { b.onclick = function() { openLectureById(b.dataset.s, b.dataset.open); }; });
}

// ---------- بطاقات المراجعة ----------
let flash = { cards: [], i: 0, back: false };
function openFlash(cards, title) {
    if (!cards.length) { alert('مفيش أسئلة للمراجعة.'); return; }
    flash = { cards: cards.slice(), i: 0, back: false };
    genModal('🃏 ' + title, '<div id="flash-card" class="flash-card" onclick="flipFlash()"></div><div class="acc-btns" style="margin-top:.8rem"><button class="btn-track-secondary" onclick="stepFlash(1)">السابق</button><button class="btn-track-secondary" onclick="stepFlash(-1)">التالي</button><button class="btn-track-secondary" onclick="shuffleFlash()">🔀 خلط</button></div>');
    drawFlash();
}
function drawFlash() {
    const c = flash.cards[flash.i];
    $('flash-card').innerHTML = '<small>' + (flash.i + 1) + ' / ' + flash.cards.length + ' — ' + (flash.back ? 'الإجابة' : 'السؤال (اضغط للقلب)') + '</small><div class="flash-txt">' + esc(flash.back ? (c.a || '—') : c.q) + '</div>';
    $('flash-card').classList.toggle('back', flash.back);
}
function flipFlash() { flash.back = !flash.back; drawFlash(); }
function stepFlash(d) { flash.i = (flash.i - d + flash.cards.length) % flash.cards.length; flash.back = false; drawFlash(); }
function shuffleFlash() { flash.cards = shuffle(flash.cards); flash.i = 0; flash.back = false; drawFlash(); }
function flashFromQuiz() {
    if (!activeQuiz) return;
    closeModal('quiz-start-modal');
    openFlash(activeQuiz.questions.map(function(q) { return { q: q.text, a: qAnswerText(q, activeQuiz) }; }), activeQuiz.title);
}
function flashFromStars() {
    const st = starsGet();
    closeModal('gen-modal');
    openFlash(Object.keys(st).map(function(k) { return { q: st[k].q, a: st[k].a }; }), 'أسئلتي المميزة');
}

// ---------- وضع الامتحان الحقيقي ----------
async function openExamMode() {
    try { await loadQuizzes(); } catch (e) {}
    let pool = 0;
    quizzes.forEach(function(z) { (z.questions || []).forEach(function(q) { if (qType(z, q) !== 'essay') pool++; }); });
    if (pool < 5) { alert('مفيش أسئلة كفاية لسه.'); return; }
    const opts = [20, 30, 50].filter(function(n) { return n <= pool; });
    if (!opts.length) opts.push(pool);
    genModal('🎓 امتحان حقيقي',
        '<p class="gen-note">أسئلة عشوائية من كل الاختبارات، وقت صارم (دقيقة لكل سؤال) وبتتسلم تلقائي. مش بيدخل في الترتيب ومحاولاته مفتوحة.</p>' +
        '<div class="form-group"><label>عدد الأسئلة</label><select id="exam-n">' + opts.map(function(n) { return '<option value="' + n + '">' + n + ' سؤال — ' + n + ' دقيقة</option>'; }).join('') + '</select></div>' +
        '<button class="btn-submit" onclick="startExam()">ابدأ الامتحان</button>');
}

function startExam() {
    const n = parseInt($('exam-n').value, 10);
    let pool = [];
    quizzes.forEach(function(z) {
        (z.questions || []).forEach(function(q) {
            const t = qType(z, q);
            if (t !== 'essay') pool.push(Object.assign({}, q, { type: t, qz: z.id, qt: z.title }));
        });
    });
    const list = shuffle(pool).slice(0, n);
    activeQuiz = { id: '__exam', title: 'امتحان حقيقي', questions: list, timeLimit: n };
    quizRun = { questions: list, minutes: n, startedAt: Date.now(), endAt: Date.now() + n * 60000, submitted: false, practice: false, exam: true };
    closeModal('gen-modal');
    renderQuizSolvePage();
}

// ---------- مشاركة النتيجة ----------
function shareResult() {
    if (!lastShare) return;
    const s = lastShare;
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1350;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1080, 1350);
    g.addColorStop(0, '#2a1352'); g.addColorStop(1, '#120726');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.strokeStyle = '#f0bd68'; x.lineWidth = 8; x.strokeRect(40, 40, 1000, 1270);
    x.textAlign = 'center'; x.direction = 'rtl';
    x.fillStyle = '#f0bd68'; x.font = 'bold 64px Tajawal, sans-serif'; x.fillText('الخلاصة | Top Notes', 540, 170);
    x.fillStyle = '#ffffff'; x.font = '48px Tajawal, sans-serif'; x.fillText(s.name, 540, 330);
    x.fillStyle = '#cfbfe9'; x.font = '40px Tajawal, sans-serif'; x.fillText(s.title.slice(0, 40), 540, 410);
    x.fillStyle = '#ffe2a3'; x.font = 'bold 260px Tajawal, sans-serif'; x.fillText(s.percent + '%', 540, 760);
    x.fillStyle = '#f0bd68'; x.font = 'bold 110px Tajawal, sans-serif'; x.fillText(s.grade, 540, 930);
    x.fillStyle = '#ffffff'; x.font = '46px Tajawal, sans-serif'; x.fillText(s.score + ' من ' + s.total, 540, 1030);
    x.fillStyle = '#cfbfe9'; x.font = '36px Tajawal, sans-serif'; x.fillText('جرّب تتحداني على موقع الخلاصة 💪', 540, 1220);
    const text = 'جبت ' + s.percent + '% (' + s.grade + ') في "' + s.title + '" على موقع الخلاصة | Top Notes 🎓 تعالى جرّب وشوف هتجيب كام!';
    c.toBlob(function(b) {
        if (!b) return;
        const f = new File([b], 'result.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [f] })) {
            navigator.share({ files: [f], text: text }).catch(function() {});
        } else {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(b); a.download = 'نتيجتي.png';
            document.body.appendChild(a); a.click(); a.remove();
            window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
        }
    }, 'image/png');
}

// ---------- شاشة اللوجو ----------
function initSplash() {
    const sp = $('splash');
    if (!sp) return;
    let seen = false;
    try { seen = sessionStorage.getItem('kh_splash') === '1'; } catch (e) {}
    if (seen) { sp.remove(); return; }
    try { sessionStorage.setItem('kh_splash', '1'); } catch (e) {}
    const done = function() {
        if (!sp.parentNode) return;
        sp.classList.add('out');
        setTimeout(function() { if (sp.parentNode) sp.remove(); }, 700);
    };
    sp.addEventListener('click', done);
    setTimeout(done, 3300);
}
initSplash();

// ---------- ملفات التطبيق (PWA) ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function() { navigator.serviceWorker.register('sw.js').catch(function() {}); });
}
if (lsGet('kh_eye', false)) document.body.classList.add('eye');
applyPalette(lsGet('kh_palette', 'royal'));

window.showPage = showPage;
window.pomoToggle = pomoToggle;
window.pomoReset = pomoReset;
window.pomoSkip = pomoSkip;
window.pomoPanel = pomoPanel;
window.closeVerse = closeVerse;
window.toggleTheme = toggleTheme;
window.handleAuth = handleAuth;
window.logout = logout;
window.openAuthModal = openAuthModal;
window.openWhatsAppModal = openWhatsAppModal;
window.closeModal = closeModal;
window.scrollToTop = scrollToTop;
window.renderSubjects = renderSubjects;
window.openAddSubjectModal = openAddSubjectModal;
window.saveSubject = saveSubject;
window.deleteSubject = deleteSubject;
window.openSubjectDetail = openSubjectDetail;
window.goBackToTrack = goBackToTrack;
window.openAddLectureModal = openAddLectureModal;
window.addLinkRow = addLinkRow;
window.renderLectures = renderLectures;
window.openEditLecture = openEditLecture;
window.moveLecture = moveLecture;
window.toggleStudied = toggleStudied;
window.reviewMistakes = reviewMistakes;
window.saveLectureData = saveLectureData;
window.deleteLecture = deleteLecture;
window.openLectureDetail = openLectureDetail;
// ==========================================================
//  التحديث 2: العلامة المائية + التنزيل + صانع الملخصات
// ==========================================================
const WM_TEXT = 'Top Notes';
let wmCache = {};
let mediaDl = null;

function drawWatermark(ctx, w, h) {
    return; // العلامة المائية متقفلة
    const size = Math.max(14, Math.round(Math.min(w, h * 0.8) / 18));
    ctx.save();
    ctx.font = 'bold ' + size + 'px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'ltr';
    ctx.lineWidth = Math.max(1, size / 14);
    ctx.strokeStyle = 'rgba(0,0,0,0.20)';
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    const stepX = size * 6.5, stepY = size * 3.6;
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 6);
    const diag = Math.sqrt(w * w + h * h);
    let row = 0;
    for (let y = -diag; y <= diag; y += stepY, row++) {
        for (let x = -diag + (row % 2) * stepX / 2; x <= diag; x += stepX) {
            ctx.strokeText(WM_TEXT, x, y);
            ctx.fillText(WM_TEXT, x, y);
        }
    }
    ctx.restore();
}

function loadImg(url) {
    return new Promise(function(resolve, reject) {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = function() { resolve(im); };
        im.onerror = function() { reject(new Error('img')); };
        im.src = url;
    });
}

function cldLimit(url, w) {
    if (url.indexOf('/image/upload/') === -1) return url;
    return url.replace('/image/upload/', '/image/upload/w_' + w + ',c_limit/');
}

// بترجع صورة عليها العلامة المائية (مطبوعة جوه الصورة نفسها)
async function wmImage(url, maxW) {
    const key = url + '|' + (maxW || 0);
    if (wmCache[key]) return wmCache[key];
    const img = await loadImg(maxW ? cldLimit(url, maxW) : url);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0);
    drawWatermark(x, c.width, c.height);
    const blob = await new Promise(function(r) { c.toBlob(r, 'image/jpeg', 0.9); });
    const out = { url: URL.createObjectURL(blob), blob: blob, w: c.width, h: c.height };
    wmCache[key] = out;
    return out;
}

function freeMedia() {
    Object.keys(wmCache).forEach(function(k) {
        if (k.indexOf('|pdf') !== -1 || k.indexOf('/pg_') !== -1) { try { URL.revokeObjectURL(wmCache[k].url); } catch (e) {} delete wmCache[k]; }
    });
    mediaDl = null;
    const b = document.getElementById('media-dl');
    if (b) b.style.display = 'none';
}

function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 4000);
}

function baseName(n) { return String(n || 'file').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_'); }

// الصور المصغرة في صفحة المحاضرة (بالعلامة المائية)
function hydrateThumbs(root) {
    root.querySelectorAll('img[data-wm]').forEach(function(im) {
        const u = im.getAttribute('data-wm');
        wmImage(u, 500).then(function(r) { im.src = r.url; }).catch(function() { im.src = u; });
    });
}

// ---------- كاتب PDF بسيط (صور JPEG فقط، من غير مكتبات) ----------
async function blobToBytes(blob) { return new Uint8Array(await blob.arrayBuffer()); }

async function makePdf(pages) {
    const enc = new TextEncoder();
    const parts = [];
    const offs = [];
    let len = 0;
    function push(x) { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; }
    function obj(id, body) { offs[id] = len; push(id + ' 0 obj\n'); push(body); push('\nendobj\n'); }
    const n = pages.length;
    push('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    const kids = [];
    for (let i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');
    for (let i = 0; i < n; i++) {
        const p = pages[i];
        const pw = 595.28, ph = Math.round(p.h / p.w * pw * 100) / 100;
        const base = 3 + i * 3;
        const bytes = await blobToBytes(p.blob);
        obj(base, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + (base + 2) + ' 0 R >> >> /Contents ' + (base + 1) + ' 0 R >>');
        const content = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
        obj(base + 1, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
        offs[base + 2] = len;
        push((base + 2) + ' 0 obj\n');
        push('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + bytes.length + ' >>\nstream\n');
        push(bytes);
        push('\nendstream\nendobj\n');
    }
    const total = 3 + n * 3;
    const xref = len;
    let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (let i = 1; i < total; i++) x += ('0000000000' + offs[i]).slice(-10) + ' 00000 n \n';
    push(x);
    push('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
}

// ---------- زرار التنزيل في نافذة العرض ----------
async function downloadCurrent() {
    if (!mediaDl) return;
    const b = document.getElementById('media-dl');
    const old = b.innerHTML;
    b.disabled = true; b.innerHTML = '... جاري التجهيز';
    try { await mediaDl(); } catch (e) { console.error(e); alert('تعذر التنزيل: ' + (e && e.message ? e.message : e)); }
    b.disabled = false; b.innerHTML = old;
}

// التنزيل: بيتفتح ويتقفل من زرار الأدمن (meta/dl) - الأدمن دايماً يقدر ينزل
let dlOpen = false;
function setDl(fn) {
    mediaDl = fn;
    const b = document.getElementById('media-dl');
    const can = !!fn && (dlOpen || (currentUser && currentUser.isAdmin));
    if (b) b.style.display = can ? 'inline-block' : 'none';
}
function updateDlBtn() {
    const b = document.getElementById('btn-toggle-dl');
    if (!b) return;
    b.innerHTML = dlOpen ? '<i class="fa-solid fa-lock-open"></i> التنزيل: مفتوح (اضغط للقفل)' : '<i class="fa-solid fa-lock"></i> التنزيل: مقفول (اضغط للفتح)';
    b.classList.toggle('gold', dlOpen);
}
async function toggleDownloads() {
    const next = !dlOpen;
    if (!confirm(next ? 'فتح تنزيل الصور والـ PDF للطلاب؟' : 'قفل التنزيل وإخفاء الزرار من عند الطلاب؟')) return;
    try { await setDoc(doc(db, 'meta', 'dl'), { open: next, at: Date.now() }); }
    catch (e) { showErr(e, 'تغيير حالة التنزيل'); }
}
window.toggleDownloads = toggleDownloads;
try {
    onSnapshot(doc(db, 'meta', 'dl'), function(s) {
        dlOpen = !!(s.exists() && s.data().open);
        updateDlBtn();
        const b = document.getElementById('media-dl');
        if (b) b.style.display = (mediaDl && (dlOpen || (currentUser && currentUser.isAdmin))) ? 'inline-block' : 'none';
    }, function(e) { console.error('DL doc error:', e); });
} catch (e) { console.error(e); }

function viewMedia(type, index, mediaType) {
    if (!currentMediaData || !currentMediaData[mediaType] || !currentMediaData[mediaType][index]) return;

    freeMedia();
    const item = currentMediaData[mediaType][index];
    const modal = document.getElementById('media-view-modal');
    const title = document.getElementById('media-modal-title');
    const body = document.getElementById('media-modal-body');

    title.innerText = item.name;
    body.innerHTML = '';
    mediaZoom = 1;
    body.style.setProperty('--mz', 1);

    if (type === 'image') {
        body.innerHTML = '<p style="padding:1rem;color:var(--text-muted)">جاري التحميل...</p>';
        wmImage(item.data, 1800).then(function(r) {
            body.innerHTML = '<img src="' + r.url + '" alt="" draggable="false" style="width:100%; max-height:70vh; object-fit:contain; border-radius:8px; pointer-events:none;">';
        }).catch(function() {
            body.innerHTML = '<img src="' + esc(item.data) + '" alt="" draggable="false" style="width:100%; max-height:70vh; object-fit:contain; border-radius:8px; pointer-events:none;">';
        });
        setDl(async function() {
            const r = await wmImage(item.data, 0);
            saveBlob(r.blob, baseName(item.name) + '_TopNotes.jpg');
        });
    } else if (type === 'video') {
        body.innerHTML = '<video controls autoplay controlsList="nodownload noremoteplayback" disablePictureInPicture oncontextmenu="return false" src="' + item.data + '" style="width:100%; max-height:70vh; border-radius:8px;"></video>';
    } else if (type === 'pdf') {
        showPdfAsImages(item, body);
    }

    modal.style.display = 'flex';
}

function showPdfAsImages(item, body) {
    const url = item.data;
    // إيميل الطالب كعلامة إضافية (للطلاب بس)، وعلامة Top Notes مطبوعة جوه الصفحات للكل
    const showMark = !!(currentUser && !currentUser.isAdmin);
    const email = showMark ? currentUser.email : '';

    // لو الملف مش PDF على Cloudinary، نعرضه بشكل عادي (من غير علامة)
    if (!(url.indexOf('/image/upload/') !== -1 && /\.pdf($|\?)/i.test(url))) {
        body.innerHTML = '<iframe src="https://docs.google.com/gview?embedded=true&url=' + encodeURIComponent(url) + '" style="width:100%; height:70vh; border:none; border-radius:8px; background:#fff;"></iframe>';
        return;
    }

    const base = url.replace('/image/upload/', '/image/upload/pg_PAGE/').replace(/\.pdf($|\?.*)/i, '.jpg');

    const wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.userSelect = 'none';
    wrapper.style.webkitTouchCallout = 'none';
    wrapper.oncontextmenu = function() { return false; };

    const pages = document.createElement('div');
    wrapper.appendChild(pages);

    if (showMark) {
        const safeEmail = email.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><text x='20' y='110' fill='rgba(120,120,120,0.28)' font-size='16' font-family='Arial' transform='rotate(-25 160 100)'>" + safeEmail + "</text></svg>";
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:absolute; inset:0; pointer-events:none; background-repeat:repeat; background-image:url("data:image/svg+xml,' + encodeURIComponent(svg) + '");';
        wrapper.appendChild(overlay);
    }

    body.appendChild(wrapper);

    const got = [];
    let finished = false;
    let waiters = [];

    setDl(async function() {
        if (!finished) {
            toast('استنى لحد ما الصفحات تخلص تحميل وجرّب تاني');
            return;
        }
        if (!got.length) return;
        const pdf = await makePdf(got);
        saveBlob(pdf, baseName(item.name) + '_TopNotes.pdf');
    });

    (async function loop() {
        for (let p = 1; p <= 150; p++) {
            let r;
            try {
                r = await wmImage(base.replace('PAGE', p), 0);
            } catch (e) {
                if (p === 1) pages.innerHTML = '<p style="padding:1rem;">تعذر عرض الملف</p>';
                break;
            }
            got.push(r);
            const img = new Image();
            img.draggable = false;
            img.style.cssText = 'width:100%; display:block; margin-bottom:8px; border-radius:6px; pointer-events:none;';
            img.src = r.url;
            pages.appendChild(img);
        }
        finished = true;
    })();
}

// ---------- صانع الملخصات (للأدمن) ----------
const SM = { W: 1240, H: 1754, M: 100 };
const SM_FONT = 'Tajawal, Arial, sans-serif';

const SM_SAMPLE = '# مقدمة في المحاسبة المالية\n\nالمحاسبة هي لغة الأعمال، وهدفها توفير معلومات مالية تساعد على اتخاذ القرارات.\n\n## أهم المفاهيم\n- الأصول: ما تملكه المنشأة.\n- الخصوم: ما على المنشأة من التزامات.\n- حقوق الملكية = الأصول - الخصوم.\n\n## خطوات الدورة المحاسبية\n1. تحليل العملية وتسجيلها في اليومية.\n2. الترحيل إلى دفتر الأستاذ.\n3. إعداد ميزان المراجعة.\n4. إعداد القوائم المالية.\n\n> تذكّر: المعادلة المحاسبية لازم تتزن دايماً (الأصول = الخصوم + حقوق الملكية).\n\n### ملحوظة للامتحان\nالأسئلة غالباً بتيجي على تصحيح الأخطاء وميزان المراجعة.';

function smParse(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const out = [];
    let para = [];
    const flush = function() { if (para.length) { out.push({ t: 'p', text: para.join(' ') }); para = []; } };
    lines.forEach(function(raw) {
        const l = raw.trim();
        let m;
        if (!l) { flush(); return; }
        if (l === '---') { flush(); out.push({ t: 'break' }); return; }
        if ((m = l.match(/^(#{1,3})\s+(.*)$/))) { flush(); out.push({ t: 'h' + m[1].length, text: m[2] }); return; }
        if ((m = l.match(/^[-•*]\s+(.*)$/))) { flush(); out.push({ t: 'li', text: m[1] }); return; }
        if ((m = l.match(/^([0-9٠-٩]+)[\.\)]\s+(.*)$/))) { flush(); out.push({ t: 'ol', n: m[1], text: m[2] }); return; }
        if ((m = l.match(/^>\s*(.*)$/))) { flush(); out.push({ t: 'note', text: m[1] }); return; }
        para.push(l);
    });
    flush();
    return out;
}

function smWrap(ctx, text, maxW) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    words.forEach(function(w) {
        const t = cur ? cur + ' ' + w : w;
        if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; }
        else cur = t;
    });
    if (cur) lines.push(cur);
    return lines;
}

function smNewPage(title, first) {
    const c = document.createElement('canvas');
    c.width = SM.W; c.height = SM.H;
    const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, SM.W, SM.H);
    const hh = first ? 250 : 110;
    const g = x.createLinearGradient(0, 0, SM.W, hh);
    g.addColorStop(0, '#2a1352'); g.addColorStop(1, '#5b2fa3');
    x.fillStyle = g; x.fillRect(0, 0, SM.W, hh);
    x.fillStyle = '#f0bd68'; x.fillRect(0, hh, SM.W, 6);
    x.direction = 'rtl'; x.textAlign = 'right'; x.textBaseline = 'alphabetic';
    if (first) {
        x.fillStyle = '#ffe2a3'; x.font = '700 30px ' + SM_FONT;
        x.fillText('الخلاصة | Top Notes', SM.W - SM.M, 80);
        x.fillStyle = '#ffffff'; x.font = '900 58px ' + SM_FONT;
        const tl = smWrap(x, title || 'ملخص', SM.W - SM.M * 2);
        tl.slice(0, 2).forEach(function(l, i) { x.fillText(l, SM.W - SM.M, 155 + i * 70); });
    } else {
        x.fillStyle = '#ffe2a3'; x.font = '700 32px ' + SM_FONT;
        x.fillText('الخلاصة | Top Notes', SM.W - SM.M, 70);
        x.textAlign = 'left'; x.direction = 'ltr';
        x.fillStyle = '#ffffff'; x.font = '700 26px ' + SM_FONT;
        x.fillText(String(title || '').slice(0, 40), SM.M, 68);
        x.direction = 'rtl'; x.textAlign = 'right';
    }
    return { c: c, x: x, y: hh + 60 };
}

async function smRender(title, blocks) {
    try { await document.fonts.load('900 40px Tajawal'); await document.fonts.load('700 30px Tajawal'); await document.fonts.load('400 30px Tajawal'); } catch (e) {}
    const pages = [];
    let pg = smNewPage(title, true);
    pages.push(pg);
    const LIM = SM.H - 120;
    const newPage = function() { pg = smNewPage(title, false); pages.push(pg); };
    const W = SM.W - SM.M * 2;
    const R = SM.W - SM.M;

    blocks.forEach(function(b) {
        const x = pg.x;
        if (b.t === 'break') { newPage(); return; }

        let font, color, lh, indent = 0, gapBefore = 0, gapAfter = 0;
        if (b.t === 'h1') { font = '900 50px ' + SM_FONT; color = '#2a1352'; lh = 72; gapBefore = 24; gapAfter = 10; }
        else if (b.t === 'h2') { font = '700 42px ' + SM_FONT; color = '#4a2a8a'; lh = 62; gapBefore = 20; gapAfter = 6; }
        else if (b.t === 'h3') { font = '700 36px ' + SM_FONT; color = '#6b2fc4'; lh = 56; gapBefore = 14; gapAfter = 4; }
        else if (b.t === 'li' || b.t === 'ol') { font = '400 34px ' + SM_FONT; color = '#1c1530'; lh = 56; indent = 56; gapAfter = 6; }
        else if (b.t === 'note') { font = '700 33px ' + SM_FONT; color = '#5a3a00'; lh = 54; indent = 50; gapBefore = 12; gapAfter = 16; }
        else { font = '400 34px ' + SM_FONT; color = '#1c1530'; lh = 58; gapAfter = 12; }

        x.font = font;
        const lines = smWrap(x, b.text, W - indent);
        const isHead = b.t[0] === 'h';
        const need = isHead ? lh * lines.length + lh : lh * Math.min(lines.length, 2);
        if (pg.y + gapBefore + need > LIM) { newPage(); }
        pg.y += gapBefore;

        let boxTop = pg.y;
        lines.forEach(function(l, i) {
            if (pg.y + lh > LIM) {
                if (b.t === 'note') { smNoteBox(pg, boxTop, pg.y); }
                newPage(); boxTop = pg.y;
            }
            const cx = pg.x;
            cx.direction = 'rtl'; cx.textAlign = 'right'; cx.textBaseline = 'alphabetic';
            cx.font = font; cx.fillStyle = color;
            const base = pg.y + lh * 0.72;
            if (b.t === 'li' && i === 0) {
                cx.beginPath(); cx.arc(R - 14, base - 12, 7, 0, Math.PI * 2); cx.fillStyle = '#d4903a'; cx.fill(); cx.fillStyle = color;
            }
            if (b.t === 'ol' && i === 0) {
                cx.fillStyle = '#d4903a'; cx.font = '700 34px ' + SM_FONT; cx.fillText(b.n + '.', R, base); cx.fillStyle = color; cx.font = font;
            }
            cx.fillText(l, R - indent, base);
            pg.y += lh;
        });
        if (b.t === 'note') smNoteBox(pg, boxTop, pg.y);
        if (isHead) {
            const cx = pg.x;
            if (b.t === 'h1') { cx.fillStyle = '#f0bd68'; cx.fillRect(SM.M, pg.y + 2, W, 4); pg.y += 8; }
        }
        pg.y += gapAfter;
    });

    pages.forEach(function(p, i) {
        const x = p.x;
        x.direction = 'rtl'; x.textAlign = 'center'; x.fillStyle = '#7a6a99'; x.font = '400 26px ' + SM_FONT;
        x.fillText('صفحة ' + (i + 1) + ' من ' + pages.length, SM.W / 2, SM.H - 50);
        drawWatermark(x, SM.W, SM.H);
    });
    return pages.map(function(p) { return p.c; });
}

// صندوق الملاحظة: بيترسم خلف النص بعد ما النص يتكتب
function smNoteBox(pg, top, bottom) {
    const x = pg.x;
    x.save();
    x.globalCompositeOperation = 'destination-over';
    x.fillStyle = '#fff6dc';
    x.fillRect(SM.M - 20, top - 8, SM.W - SM.M * 2 + 40, bottom - top + 16);
    x.fillStyle = '#f0bd68';
    x.fillRect(SM.W - SM.M + 14, top - 8, 8, bottom - top + 16);
    x.restore();
}

let smPages = [];

async function smPreview() {
    const title = $('sm-title').value.trim();
    const text = $('sm-text').value;
    lsSet('kh_sm_draft', { t: title, x: text });
    const box = $('sm-preview');
    box.innerHTML = '<p class="gen-note">جاري التجهيز...</p>';
    if (!text.trim()) { box.innerHTML = '<p class="gen-note">اكتب النص الأول.</p>'; smPages = []; return; }
    smPages = await smRender(title, smParse(text));
    box.innerHTML = '';
    smPages.forEach(function(c) {
        const im = new Image();
        im.src = c.toDataURL('image/jpeg', 0.85);
        im.className = 'sm-page-img';
        im.draggable = false;
        box.appendChild(im);
    });
}

async function smDownload() {
    await smPreview();
    if (!smPages.length) return;
    const pages = [];
    for (let i = 0; i < smPages.length; i++) {
        const blob = await new Promise(function(r) { smPages[i].toBlob(r, 'image/jpeg', 0.92); });
        pages.push({ blob: blob, w: smPages[i].width, h: smPages[i].height });
    }
    const pdf = await makePdf(pages);
    saveBlob(pdf, baseName($('sm-title').value.trim() || 'ملخص') + '_TopNotes.pdf');
    toast('تم تنزيل الملخص ✅');
}

function smSample() { $('sm-title').value = 'مقدمة في المحاسبة المالية'; $('sm-text').value = SM_SAMPLE; }
function smClear() { if (confirm('مسح النص؟')) { $('sm-title').value = ''; $('sm-text').value = ''; $('sm-preview').innerHTML = ''; lsSet('kh_sm_draft', null); } }
function smOpen() {
    const d = lsGet('kh_sm_draft', null);
    if (d && !$('sm-text').value) { $('sm-title').value = d.t || ''; $('sm-text').value = d.x || ''; }
}

window.downloadCurrent = downloadCurrent;
window.smPreview = smPreview;
window.smDownload = smDownload;
window.smSample = smSample;
window.smClear = smClear;


// ==========================================================
//  القرآن الكريم أثناء المذاكرة (الشيخ ياسر الدوسري)
// ==========================================================
const QURAN_BASE = 'https://server11.mp3quran.net/yasser/';
const QURAN_LIST = [
    { n: 1, t: 'الفاتحة' }, { n: 2, t: 'البقرة' }, { n: 3, t: 'آل عمران' }, { n: 23, t: 'المؤمنون' },
    { n: 18, t: 'الكهف' }, { n: 36, t: 'يس' }, { n: 55, t: 'الرحمن' }, { n: 56, t: 'الواقعة' },
    { n: 67, t: 'الملك' }, { n: 112, t: 'الإخلاص' }, { n: 113, t: 'الفلق' }, { n: 114, t: 'الناس' }
];
let qAudio = null;
let qIdx = 0;
let qFails = 0;

function qUrl(i) { return QURAN_BASE + ('00' + QURAN_LIST[i].n).slice(-3) + '.mp3'; }

function qEnsure() {
    if (qAudio) return;
    qAudio = new Audio();
    qAudio.preload = 'none';
    qAudio.addEventListener('ended', function() { qFails = 0; quranStep(1); });
    qAudio.addEventListener('play', qSync);
    qAudio.addEventListener('pause', qSync);
    qAudio.addEventListener('error', function() {
        qFails++;
        if (qFails >= QURAN_LIST.length) { toast('تعذر تشغيل القرآن دلوقتي، جرّب بعدين'); qFails = 0; qSync(); return; }
        toast('تعذر تشغيل السورة، هنجرّب اللي بعدها');
        quranStep(1);
    });
    const sel = $('quran-sel');
    sel.innerHTML = QURAN_LIST.map(function(x, i) { return '<option value="' + i + '">' + x.t + '</option>'; }).join('');
    if ('mediaSession' in navigator) {
        try {
            navigator.mediaSession.setActionHandler('play', function() { qAudio.play(); });
            navigator.mediaSession.setActionHandler('pause', function() { qAudio.pause(); });
            navigator.mediaSession.setActionHandler('nexttrack', function() { quranStep(1); });
            navigator.mediaSession.setActionHandler('previoustrack', function() { quranStep(-1); });
        } catch (e) {}
    }
}

function qSync() {
    const b = $('quran-toggle');
    if (b) b.innerText = (qAudio && !qAudio.paused) ? '⏸' : '▶';
}

function quranLoad(i, play) {
    qEnsure();
    qIdx = ((i % QURAN_LIST.length) + QURAN_LIST.length) % QURAN_LIST.length;
    qAudio.src = qUrl(qIdx);
    $('quran-sel').value = String(qIdx);
    $('quran-name').innerText = 'سورة ' + QURAN_LIST[qIdx].t;
    lsSet('kh_quran_idx', qIdx);
    if ('mediaSession' in navigator && window.MediaMetadata) {
        try { navigator.mediaSession.metadata = new MediaMetadata({ title: 'سورة ' + QURAN_LIST[qIdx].t, artist: 'ياسر الدوسري', album: 'الخلاصة | Top Notes' }); } catch (e) {}
    }
    $('quran-player').style.display = 'flex';
    if (play) { const p = qAudio.play(); if (p && p.catch) p.catch(function() { qSync(); }); }
    qSync();
}

function quranStep(d) { quranLoad(qIdx + d, true); }

function quranToggle() {
    qEnsure();
    if (!qAudio.src) { quranLoad(lsGet('kh_quran_idx', 0), true); return; }
    if (qAudio.paused) qAudio.play(); else qAudio.pause();
}

function quranPick(v) { quranLoad(parseInt(v, 10) || 0, true); }

function openQuran() {
    closeModal('quran-offer');
    qEnsure();
    if (!qAudio.src) quranLoad(lsGet('kh_quran_idx', 0), true);
    else { $('quran-player').style.display = 'flex'; if (qAudio.paused) qAudio.play(); }
}

function stopQuran() {
    if (qAudio) { qAudio.pause(); qAudio.removeAttribute('src'); qAudio.load(); }
    const p = $('quran-player');
    if (p) p.style.display = 'none';
    qSync();
}

function offerQuran() {
    if (!currentUser || currentUser.isStoryEditor) return;
    if (qAudio && qAudio.src && !qAudio.paused) return;
    if (lsGet('kh_quran_skip', '') === todayKey()) return;
    $('quran-offer').style.display = 'flex';
}

function skipQuran() {
    lsSet('kh_quran_skip', todayKey());
    closeModal('quran-offer');
}

window.openQuran = openQuran;
window.stopQuran = stopQuran;
window.skipQuran = skipQuran;
window.quranStep = quranStep;
window.quranToggle = quranToggle;
window.quranPick = quranPick;

// ==========================================================
//  قسم القصص والسير (مساحة مستقلة)
// ==========================================================
const ST_SECTIONS = [
    { id: 'anbiya', icon: '🌙', name: 'قصص الأنبياء والمرسلين', desc: 'قصص الأنبياء عليهم السلام وعِبَرها' },
    { id: 'sahaba', icon: '🕌', name: 'سيَر الصحابة', desc: 'حياة الصحابة رضي الله عنهم ومواقفهم' },
    { id: 'asma', icon: '📖', name: 'أسماء الله الحسنى ومعانيها', desc: 'نتعرّف على أسماء الله ومعانيها' },
    { id: 'mawaez', icon: '🤲', name: 'مواعظ وقصص مؤثرة', desc: 'قصص وعِبر تلين القلوب' },
    { id: 'seera', icon: '⭐', name: 'السيرة النبوية', desc: 'سيرة النبي ﷺ مرتبة ومبسطة' }
];
let stView = { v: 'home', sec: null, story: null };
let stList = [];
let stSaving = false;
let stEditing = null;
const stSecOf = function(id) { return ST_SECTIONS.filter(function(s) { return s.id === id; })[0]; };

function stFont() { return lsGet('kh_st_font', 1.15); }

function openStories() {
    if (!currentUser) { openAuthModal(); return; }
    if (siteDisabled && !canEditStories()) return;
    $('stories-app').style.display = 'block';
    document.body.style.overflow = 'hidden';
    stGo('home');
}

function closeStories() {
    $('stories-app').style.display = 'none';
    document.body.style.overflow = '';
    window.scrollTo(0, 0);
}

function stBar(backFn, title) {
    return '<div class="st-bar">' +
        '<button class="st-back" onclick="' + backFn + '">→ رجوع</button>' +
        '<div class="st-bar-title">' + esc(title) + '</div>' +
        (isStoryEditor() ? '<button class="st-exit" onclick="openChangePassword()">🔑</button><button class="st-exit" onclick="logout()">خروج</button>' : '<button class="st-exit" onclick="closeStories()">🏠 موقع المذاكرة</button>') + '</div>';
}

function stGo(v, a, b) {
    const box = $('stories-body');
    $('stories-app').scrollTop = 0;
    if (v === 'home') { stView = { v: 'home' }; stHome(box); }
    else if (v === 'list') { stView = { v: 'list', sec: a }; stListView(box, a); }
    else if (v === 'read') { stView = { v: 'read', sec: a, story: b }; stRead(box, a, b); }
}

function stHome(box) {
    let h = '<div class="st-hero"><div class="st-moon">🌙</div><h1>قصص وسيَر</h1><p>مساحة هادية للقراءة والتأمل</p>' +
        (isStoryEditor() ? '<button class="st-exit big" onclick="logout()">خروج</button>' : '<button class="st-exit big" onclick="closeStories()">🏠 العودة لموقع المذاكرة</button>') + '</div><div class="st-grid">';
    ST_SECTIONS.forEach(function(s) {
        h += '<div class="st-card" onclick="stGo(\'list\',\'' + s.id + '\')"><div class="st-ic">' + s.icon + '</div><h3>' + esc(s.name) + '</h3><p>' + esc(s.desc) + '</p></div>';
    });
    box.innerHTML = h + '</div>';
}

async function stLoad(sec, force) {
    const key = 'st_' + sec;
    if (!force) { const c = cacheGet(key); if (c) return c; }
    try {
        const snap = await getDocs(query(collection(db, 'stories'), where('sectionId', '==', sec)));
        const arr = [];
        snap.forEach(function(d) { arr.push(Object.assign({ id: d.id }, d.data())); });
        arr.sort(function(a, b) { return (a.order || 0) - (b.order || 0); });
        cacheSet(key, arr);
        return arr;
    } catch (e) {
        console.error(e);
        return cacheStale(key) || [];
    }
}

async function stListView(box, sec) {
    const s = stSecOf(sec);
    box.innerHTML = stBar("stGo('home')", s.name) + '<div class="st-wrap"><p class="gen-note">جاري التحميل...</p></div>';
    stList = await stLoad(sec);
    if (stView.v !== 'list' || stView.sec !== sec) return;
    let h = stBar("stGo('home')", s.name) + '<div class="st-wrap">';
    if (canEditStories()) h += '<button class="st-add" onclick="stEdit(null)">➕ إضافة قصة</button>';
    if (!stList.length) h += '<p class="st-empty">لسه مفيش محتوى هنا. قريبًا بإذن الله 🌿</p>';
    stList.forEach(function(x, i) {
        h += '<div class="st-item" onclick="stGo(\'read\',\'' + sec + '\',\'' + esc(x.id) + '\')"><span class="st-num">' + (i + 1) + '</span><span class="st-it">' + esc(x.title) + '</span><span class="st-arrow">‹</span></div>';
    });
    box.innerHTML = h + '</div>';
}

function stInline(t) {
    return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}

function stBodyHtml(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    let h = '', ul = false, para = [];
    const fp = function() { if (para.length) { h += '<p>' + stInline(para.join(' ')) + '</p>'; para = []; } };
    const fu = function() { if (ul) { h += '</ul>'; ul = false; } };
    lines.forEach(function(raw) {
        const l = raw.trim();
        let m;
        if (!l) { fp(); fu(); return; }
        if (l === '---') { fp(); fu(); h += '<hr>'; return; }
        if ((m = l.match(/^(#{2,3})\s+(.*)$/))) { fp(); fu(); h += '<h' + m[1].length + '>' + stInline(m[2]) + '</h' + m[1].length + '>'; return; }
        if ((m = l.match(/^#\s+(.*)$/))) { fp(); fu(); h += '<h2>' + stInline(m[1]) + '</h2>'; return; }
        if ((m = l.match(/^[-•*]\s+(.*)$/))) { fp(); if (!ul) { h += '<ul>'; ul = true; } h += '<li>' + stInline(m[1]) + '</li>'; return; }
        if ((m = l.match(/^>\s*(.*)$/))) { fp(); fu(); h += '<blockquote>' + stInline(m[1]) + '</blockquote>'; return; }
        fu(); para.push(l);
    });
    fp(); fu();
    return h;
}

async function stRead(box, sec, id) {
    let x = stList.filter(function(s) { return s.id === id; })[0];
    if (!x) { stList = await stLoad(sec); x = stList.filter(function(s) { return s.id === id; })[0]; }
    if (!x) { stGo('list', sec); return; }
    stView.story = x;
    let h = stBar("stGo('list','" + sec + "')", stSecOf(sec).name) + '<div class="st-wrap">';
    h += '<div class="st-read-tools"><button onclick="stFontStep(-0.1)">A−</button><button onclick="stFontStep(0.1)">A+</button>';
    if (canEditStories()) h += '<button onclick="stEdit(\'' + esc(x.id) + '\')">✏️ تعديل</button><button class="danger" onclick="stDelete(\'' + esc(x.id) + '\')">🗑 حذف</button>';
    h += '</div><article class="st-article" style="font-size:' + stFont() + 'rem"><h1>' + esc(x.title) + '</h1>' + stCleanHtml(x.html || stBodyHtml(x.body));
    (x.images || []).forEach(function(im) {
        h += '<img class="st-img" draggable="false" src="' + esc(im.data) + '" alt="">';
    });
    if (x.links && x.links.length) {
        h += '<div class="st-links">';
        x.links.forEach(function(l) { h += '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">🔗 ' + esc(l.name) + '</a>'; });
        h += '</div>';
    }
    h += '</article>';
    const i = stList.indexOf(x);
    h += '<div class="st-nav">';
    if (stList[i + 1]) h += '<button onclick="stGo(\'read\',\'' + sec + '\',\'' + esc(stList[i + 1].id) + '\')">التالية ←</button>';
    if (i > 0) h += '<button onclick="stGo(\'read\',\'' + sec + '\',\'' + esc(stList[i - 1].id) + '\')">→ السابقة</button>';
    box.innerHTML = h + '</div></div>';
}

function stFontStep(d) {
    const f = Math.min(1.8, Math.max(0.9, stFont() + d));
    lsSet('kh_st_font', f);
    const a = document.querySelector('.st-article');
    if (a) a.style.fontSize = f + 'rem';
}


// ---------- محرر القصص (من غير علامات) ----------
function stCleanHtml(html) {
    const doc_ = new DOMParser().parseFromString('<div id="r">' + String(html || '') + '</div>', 'text/html');
    const MAP = { H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h3', B: 'b', STRONG: 'b', UL: 'ul', OL: 'ul', LI: 'li', BLOCKQUOTE: 'blockquote', P: 'p', DIV: 'p', BR: 'br', HR: 'hr' };
    function walk(n) {
        let out = '';
        n.childNodes.forEach(function(c) {
            if (c.nodeType === 3) { out += esc(c.nodeValue); return; }
            if (c.nodeType !== 1) return;
            const t = MAP[c.tagName];
            if (!t) { out += walk(c); return; }
            if (t === 'br' || t === 'hr') { out += '<' + t + '>'; return; }
            const inner = walk(c);
            if (!inner.replace(/<br>/g, '').trim() && t !== 'li') return;
            out += '<' + t + '>' + inner + '</' + t + '>';
        });
        return out;
    }
    return walk(doc_.getElementById('r'));
}

function stFmt(kind) {
    const ed = $('st-editor');
    if (!ed) return;
    ed.focus();
    const cur = String(document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, '');
    if (kind === 'bold') document.execCommand('bold');
    else if (kind === 'ul') document.execCommand('insertUnorderedList');
    else if (kind === 'p') { document.execCommand('formatBlock', false, 'p'); }
    else {
        const tag = kind === 'quote' ? 'blockquote' : kind;
        document.execCommand('formatBlock', false, cur === tag ? 'p' : tag);
    }
}

document.addEventListener('paste', function(e) {
    const ed = $('st-editor');
    if (!ed || !ed.contains(e.target)) return;
    e.preventDefault();
    const t = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
    const html = t.replace(/\r/g, '').split('\n').filter(function(l) { return l.trim(); }).map(function(l) { return '<p>' + esc(l.trim()) + '</p>'; }).join('');
    document.execCommand('insertHTML', false, html);
});

// ---------- الإضافة والتعديل (للأدمن) ----------
function stEdit(id) {
    if (!canEditStories()) return;
    const x = id ? stList.filter(function(s) { return s.id === id; })[0] : null;
    stEditing = x || null;
    const links = x ? (x.links || []).map(function(l) { return l.name + ' | ' + l.url; }).join('\n') : '';
    let imgs = '';
    if (x && x.images && x.images.length) {
        imgs = '<p class="gen-note">الصور الحالية (علّم اللي عايز تحذفه):</p>';
        x.images.forEach(function(im, i) {
            imgs += '<label class="st-keep"><input type="checkbox" class="st-del-img" value="' + i + '"> <img src="' + esc(im.data) + '" alt=""> حذف</label>';
        });
    }
    genModal(x ? 'تعديل القصة' : 'إضافة قصة',
        '<input id="st-title" class="sm-in" placeholder="عنوان القصة" value="' + esc(x ? x.title : '') + '">' +
        '<div class="st-tb">' +
            '<button type="button" onpointerdown="event.preventDefault()" onclick="stFmt(\'h2\')">عنوان</button>' +
            '<button type="button" onpointerdown="event.preventDefault()" onclick="stFmt(\'h3\')">عنوان فرعي</button>' +
            '<button type="button" onpointerdown="event.preventDefault()" onclick="stFmt(\'bold\')"><b>غامق</b></button>' +
            '<button type="button" onpointerdown="event.preventDefault()" onclick="stFmt(\'ul\')">• نقاط</button>' +
            '<button type="button" onpointerdown="event.preventDefault()" onclick="stFmt(\'quote\')">❝ آية/حديث</button>' +
            '<button type="button" onpointerdown="event.preventDefault()" onclick="stFmt(\'p\')">نص عادي</button>' +
        '</div>' +
        '<div id="st-editor" class="st-editor" contenteditable="true" dir="rtl" data-ph="اكتب القصة هنا... (حدد الكلام واضغط على الزرار اللي فوق لو عايز تنسقه)">' + (x ? stCleanHtml(x.html || stBodyHtml(x.body)) : '') + '</div>' +
        imgs +
        '<p class="gen-note">إضافة صور:</p><input type="file" id="st-files" accept="image/*" multiple>' +
        '<p class="gen-note">روابط (كل رابط في سطر بالشكل: الاسم | الرابط):</p>' +
        '<textarea id="st-links" rows="3" class="sm-in" dir="ltr">' + esc(links) + '</textarea>' +
        '<button class="btn-submit" id="st-save" style="margin-top:.6rem" onclick="stSave()">حفظ</button>');
}

async function stSave() {
    if (stSaving || !canEditStories()) return;
    const title = $('st-title').value.trim();
    if (!title) { alert('اكتب عنوان القصة'); return; }
    stSaving = true;
    const btn = $('st-save');
    btn.disabled = true; btn.innerText = 'جاري الحفظ...';
    try {
        const old = stEditing;
        let images = old ? (old.images || []).slice() : [];
        const del = Array.prototype.map.call(document.querySelectorAll('.st-del-img:checked'), function(c) { return +c.value; });
        images = images.filter(function(_, i) { return del.indexOf(i) === -1; });
        const files = $('st-files').files;
        for (let i = 0; i < files.length; i++) {
            btn.innerText = 'رفع صورة ' + (i + 1) + ' من ' + files.length + '...';
            images.push({ name: files[i].name, data: await uploadToCloudinary(files[i]) });
        }
        const links = [];
        $('st-links').value.split('\n').forEach(function(l) {
            const p = l.split('|');
            if (p.length >= 2 && /^https?:\/\//i.test(p.slice(1).join('|').trim())) links.push({ name: p[0].trim() || 'رابط', url: p.slice(1).join('|').trim() });
        });
        const now = Date.now();
        const id = old ? old.id : String(now);
        const sec = stView.sec;
        const doc_ = { sectionId: sec, title: title, body: '', html: stCleanHtml($('st-editor').innerHTML), images: images, links: links, order: old ? (old.order || now) : now, createdAt: old ? (old.createdAt || now) : now };
        await setDoc(doc(db, 'stories', id), doc_);
        try { localStorage.removeItem('kh_cache_st_' + sec); } catch (e) {}
        closeModal('gen-modal');
        stList = await stLoad(sec, true);
        stGo('list', sec);
        toast('تم الحفظ ✅');
    } catch (e) {
        console.error(e);
        alert('تعذر الحفظ: ' + (e && e.message ? e.message : e));
    }
    stSaving = false;
    if (btn) { btn.disabled = false; btn.innerText = 'حفظ'; }
}

async function stDelete(id) {
    if (!canEditStories()) return;
    if (!confirm('حذف القصة نهائيًا؟')) return;
    try {
        await deleteDoc(doc(db, 'stories', id));
        const sec = stView.sec;
        try { localStorage.removeItem('kh_cache_st_' + sec); } catch (e) {}
        stList = await stLoad(sec, true);
        stGo('list', sec);
    } catch (e) { alert('تعذر الحذف: ' + (e && e.message ? e.message : e)); }
}

window.celebrate = celebrate;
window.renderStudyProgress = renderStudyProgress;
window.openStories = openStories;
window.closeStories = closeStories;
window.stGo = stGo;
window.stEdit = stEdit;
window.stSave = stSave;
window.stDelete = stDelete;
window.stFontStep = stFontStep;
window.stFmt = stFmt;

window.viewMedia = viewMedia;
window.goBackToSubject = goBackToSubject;
window.renderQuizzes = renderQuizzes;
window.openAddQuizModal = openAddQuizModal;
window.addQuestionField = addQuestionField;
window.saveQuizData = saveQuizData;
window.deleteQuiz = deleteQuiz;
window.openQuizStart = openQuizStart;
window.startQuiz = startQuiz;
window.importQuestions = importQuestions;
window.openLeaderboard = openLeaderboard;
window.loadLeaderboard = loadLeaderboard;
window.setAuthMode = setAuthMode;
window.resetPassword = resetPassword;
window.submitQuizAnswers = submitQuizAnswers;
window.triggerUpdateProcess = triggerUpdateProcess;


window.togglePalPanel = togglePalPanel;
window.toggleEye = toggleEye;
window.startChallenge = startChallenge;
window.openExamsAdmin = openExamsAdmin;
window.saveExams = saveExams;
window.openChallengeAdmin = openChallengeAdmin;
window.saveChallenge = saveChallenge;
window.clearChallenge = clearChallenge;
window.lockPeek = lockPeek;
window.toggleSiteDisabled = toggleSiteDisabled;
window.changeName = changeName;
window.installApp = installApp;
window.resendVerify = resendVerify;
window.verifyDone = verifyDone;
window.toggleImportant = toggleImportant;
window.editQuiz = editQuiz;
window.toggleStar = toggleStar;
window.reportQuestion = reportQuestion;
window.openReportsAdmin = openReportsAdmin;
window.downloadBackup = downloadBackup;
window.openAdminStats = openAdminStats;
window.openSearch = openSearch;
window.toggleFav = toggleFav;
window.noteChanged = noteChanged;
window.zoomMedia = zoomMedia;
window.renderTools = renderTools;
window.flipFlash = flipFlash;
window.stepFlash = stepFlash;
window.shuffleFlash = shuffleFlash;
window.flashFromQuiz = flashFromQuiz;
window.flashFromStars = flashFromStars;
window.openExamMode = openExamMode;
window.startExam = startExam;
window.shareResult = shareResult;
window.openAnnounceModal = openAnnounceModal;
window.saveAnnouncement = saveAnnouncement;
window.logout = logout;

const genModalEl = document.getElementById('gen-modal');
if (genModalEl) genModalEl.addEventListener('click', function(e) { if (e.target === genModalEl) closeModal('gen-modal'); });

// ربط زرار حفظ المحاضرة (مرة واحدة فقط)
const saveLectureBtnEl = document.getElementById('saveLectureBtn');
if (saveLectureBtnEl) {
    saveLectureBtnEl.addEventListener('click', saveLectureData);
}

// قفل نافذة عرض الملفات بزرار Esc أو بالضغط على الخلفية
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') closeModal('media-view-modal');
});

const mediaModalEl = document.getElementById('media-view-modal');
if (mediaModalEl) {
    mediaModalEl.addEventListener('click', function(e) {
        if (e.target === mediaModalEl) closeModal('media-view-modal');
    });
}

// زرار Enter في نافذة الدخول
['auth-email', 'auth-pass', 'auth-pass2', 'auth-name'].forEach(function(id) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('keydown', function(e) { if (e.key === 'Enter') handleAuth(); });
});

// (التأثيرات اتشالت عشان الموقع يبقى أخف)
function renderStudyProgress() {}
function celebrate() {}

// ==========================================================
//  التحديث 3: الجديد على الموقع + كمّل من حيث وقفت + جدول المذاكرة + رسائل الأدمن
// ==========================================================
function lecWord(n) { return n === 1 ? 'محاضرة' : n === 2 ? 'محاضرتين' : (n >= 3 && n <= 10) ? n + ' محاضرات' : n + ' محاضرة'; }
function lsPut(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

// ---------- الفهرس الكامل (محاضرات + اختبارات) ----------
async function loadIndexAll() {
    let l = cacheGet('index'), q = cacheGet('indexq');
    if (l && q) return { l: l, q: q };
    try {
        const s = await getDoc(doc(db, 'meta', 'index'));
        const d = s.exists() ? s.data() : {};
        l = d.l || []; q = d.q || [];
        cacheSet('index', l); cacheSet('indexq', q);
        return { l: l, q: q };
    } catch (e) { return { l: cacheStale('index') || [], q: cacheStale('indexq') || [] }; }
}

let reindexTimer = null;
function rebuildIndexSoon() {
    if (!isAdminNow()) return;
    clearTimeout(reindexTimer);
    reindexTimer = setTimeout(function() { rebuildIndex(); }, 2500);
}

// ---------- الجديد ----------
const NEW_DAYS = 7;
function seenState() {
    let s = lsGet(uk('kh_seen3_'), null);
    if (!s || !s.base) { s = { base: Date.now(), done: {} }; lsPut(uk('kh_seen3_'), s); }
    return s;
}
function markSeen(key) {
    if (!currentUser || isAdminNow()) return;
    const s = seenState();
    if (!s.done[key]) { s.done[key] = 1; lsPut(uk('kh_seen3_'), s); }
}
function isFresh(ts, key) {
    ts = Number(ts) || 0;
    if (!ts || !currentUser || isAdminNow()) return false;
    const s = seenState();
    return ts > s.base && (Date.now() - ts) < NEW_DAYS * DAY && !s.done[key];
}

async function renderNewBox() {
    const box = $('new-box');
    if (!box) return;
    if (!currentUser || isAdminNow() || currentUser.isStoryEditor) { box.style.display = 'none'; return; }
    seenState();
    const idx = await loadIndexAll();
    const bySub = {};
    (idx.l || []).forEach(function(x) {
        const ts = x.c || Number(x.i) || 0;
        if (isFresh(ts, 'l' + x.i)) { (bySub[x.s] = bySub[x.s] || []).push(x); }
    });
    const subs = subjects.filter(function(s) { return isFresh(s.createdAt || s.id, 's' + s.id); });
    const qs = (idx.q || []).filter(function(x) { return isFresh(x.c || Number(x.i) || 0, 'q' + x.i); });
    let h = '', n = 0;
    subs.forEach(function(s) {
        n++;
        h += '<div class="nb-row"><button class="nb-main" data-act="sub" data-s="' + esc(s.id) + '">📚 تمت إضافة مادة جديدة: <b>' + esc(s.name) + '</b> <small>(' + esc(s.track) + ')</small></button></div>';
    });
    Object.keys(bySub).forEach(function(sid) {
        const sub = subjects.find(function(z) { return String(z.id) === String(sid); });
        if (!sub) return;
        const items = bySub[sid];
        n += items.length;
        h += '<div class="nb-row"><div class="nb-head">📘 ' + (items.length === 1 ? 'تمت إضافة محاضرة جديدة' : items.length === 2 ? 'تمت إضافة محاضرتين جديدتين' : 'تمت إضافة ' + lecWord(items.length) + ' جديدة') + ' في مادة <b>' + esc(sub.name) + '</b></div><div class="nb-chips">' +
            items.slice(0, 4).map(function(x) { return '<button class="nb-chip" data-act="lec" data-s="' + esc(sid) + '" data-l="' + esc(x.i) + '">' + esc(x.t) + '</button>'; }).join('') +
            (items.length > 4 ? '<button class="nb-chip" data-act="sub" data-s="' + esc(sid) + '">+' + (items.length - 4) + ' كمان</button>' : '') + '</div></div>';
    });
    qs.forEach(function(x) {
        n++;
        h += '<div class="nb-row"><button class="nb-main" data-act="quiz" data-q="' + esc(x.i) + '">📝 اختبار جديد: <b>' + esc(x.t) + '</b></button></div>';
    });
    if (!n) { box.style.display = 'none'; return; }
    box.innerHTML = '<div class="nb-title">🆕 جديد على الموقع</div>' + h + '<button class="nb-ok" onclick="dismissNew()">تمام، شفت كل ده ✓</button>';
    box.style.display = 'block';
    box.querySelectorAll('[data-act]').forEach(function(b) {
        b.onclick = async function() {
            const a = b.dataset.act;
            if (a === 'lec') { markSeen('l' + b.dataset.l); openLectureById(b.dataset.s, b.dataset.l); }
            else if (a === 'sub') { markSeen('s' + b.dataset.s); openLectureById(b.dataset.s, null); }
            else if (a === 'quiz') {
                markSeen('q' + b.dataset.q);
                try { await loadQuizzes(); } catch (e) {}
                const q = quizzes.find(function(z) { return String(z.id) === String(b.dataset.q); });
                if (q) { showPage('quizzes'); renderQuizzes(); openQuizStart(q); } else alert('الاختبار مش متاح دلوقتي.');
            }
            renderNewBox();
        };
    });
}

async function dismissNew() {
    const s = seenState();
    const idx = await loadIndexAll();
    (idx.l || []).forEach(function(x) { s.done['l' + x.i] = 1; });
    (idx.q || []).forEach(function(x) { s.done['q' + x.i] = 1; });
    subjects.forEach(function(x) { s.done['s' + x.id] = 1; });
    lsPut(uk('kh_seen3_'), s);
    const box = $('new-box'); if (box) box.style.display = 'none';
}

// ---------- كمّل من حيث وقفت ----------
function trackLecture(lec) {
    if (!currentUser || isAdminNow() || !lec) return;
    markSeen('l' + lec.id);
    const sub = subjects.find(function(s) { return String(s.id) === String(lec.subjectId); });
    lsPut(uk('kh_last3_'), { t: 'l', sid: String(lec.subjectId), lid: String(lec.id), title: lec.title || '', sub: sub ? sub.name : '', at: Date.now() });
}
function trackQuiz(quiz) {
    if (!currentUser || isAdminNow() || !quiz) return;
    lsPut(uk('kh_last3_'), { t: 'q', qid: String(quiz.id), title: quiz.title || '', sub: 'اختبار', at: Date.now() });
}
function renderResume() {
    const box = $('resume-box');
    if (!box) return;
    const last = (currentUser && !isAdminNow() && !currentUser.isStoryEditor) ? lsGet(uk('kh_last3_'), null) : null;
    if (!last || !last.title) { box.style.display = 'none'; return; }
    box.style.display = 'flex';
    box.innerHTML = '<div class="rs-txt"><small>كمّل من حيث وقفت</small><b>' + esc(last.title) + '</b>' + (last.sub ? '<span>' + esc(last.sub) + '</span>' : '') + '</div><button class="btn-submit rs-btn" onclick="resumeLast()">كمّل ▶</button>';
}
async function resumeLast() {
    const last = lsGet(uk('kh_last3_'), null);
    if (!last) return;
    if (last.t === 'l') { openLectureById(last.sid, last.lid); return; }
    try { await loadQuizzes(); } catch (e) {}
    const q = quizzes.find(function(z) { return String(z.id) === String(last.qid); });
    if (!q) { alert('الاختبار ده اتحذف.'); return; }
    showPage('quizzes'); renderQuizzes(); openQuizStart(q);
}

function refreshHomeExtras() {
    renderInstallCard();
    renderResume();
    renderNewBox();
}

// ---------- جدول المذاكرة (الأيام اللي قبل أول امتحان) ----------
const DEFAULT_EXAMS = [
    { n: 'أصول محاسبة (1)', d: '2026-12-19' },
    { n: 'أصول الإدارة', d: '2026-12-22' },
    { n: 'مبادئ القانون', d: '2026-12-26' },
    { n: 'رياضيات الأعمال', d: '2026-12-29' },
    { n: 'مبادئ علم السياسة', d: '2027-01-02' },
    { n: 'دراسات تجارية بلغة إنجليزية (1)', d: '2027-01-05' },
    { n: 'أصول الاقتصاد', d: '2027-01-09' }
];
const SP_STOP = ['اصول', 'مبادي', 'مبادئ', 'دراسات', 'مقدمه', 'في', 'علي', 'بلغه', 'لغه', 'مادة', 'ماده'];

function spToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function spParse(s) { const a = String(s).split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
function spIso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function spDiff(a, b) { return Math.round((a.getTime() - b.getTime()) / DAY); }
function spLabel(d) { try { return d.toLocaleDateString(window.KH_LANG === 'en' ? 'en-US' : 'ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return spIso(d); } }
function spTokens(t) {
    return normAr(t).replace(/[()\d.\-_/،,]/g, ' ').split(/\s+/).filter(function(w) { return w.length >= 3 && SP_STOP.indexOf(w) === -1; });
}
function spMatch(examName, list) {
    const en = normAr(examName).replace(/\(\s*\d+\s*\)/g, '').trim();
    let best = null, bs = 0;
    const et = spTokens(examName);
    list.forEach(function(s) {
        const sn = normAr(s.name).replace(/\(\s*\d+\s*\)/g, '').trim();
        let sc = 0;
        if (sn === en) sc = 100;
        else if (sn.indexOf(en) !== -1 || en.indexOf(sn) !== -1) sc = 50;
        else {
            const st = spTokens(s.name);
            et.forEach(function(w) { if (st.some(function(x) { return x === w || x.indexOf(w) !== -1 || w.indexOf(x) !== -1; })) sc += w.length; });
        }
        if (sc > bs) { bs = sc; best = s; }
    });
    return bs > 0 ? best : null;
}

let spIdx = null;
async function spOpen() {
    const el = $('sp-body');
    if (!el) return;
    el.innerHTML = '<p class="gen-note">جاري تجهيز الجدول...</p>';
    try { await loadHome(); } catch (e) {}
    spIdx = (await loadIndexAll()).l || [];
    spRender();
}

function spExams() {
    const today = spToday();
    let ex = (homeData.exams || []).map(function(x) { return { n: x.n, d: x.d, dt: spParse(x.d) }; })
        .filter(function(x) { return !isNaN(x.dt.getTime()) && spDiff(x.dt, today) >= 0; });
    let usedDefault = false;
    if (!ex.length) {
        ex = DEFAULT_EXAMS.map(function(x) { return { n: x.n, d: x.d, dt: spParse(x.d) }; }).filter(function(x) { return spDiff(x.dt, today) >= 0; });
        usedDefault = true;
    }
    ex.sort(function(a, b) { return a.dt - b.dt; });
    return { list: ex, usedDefault: usedDefault };
}

function spRender() {
    const el = $('sp-body');
    if (!el) return;
    const track = lsGet(uk('kh_sp_track_'), currentTrack === 'انتساب' ? 'انتساب' : 'انتظام');
    const map = lsGet(uk('kh_sp_map_'), {});
    const today = spToday();
    const E = spExams();
    const upcoming = E.list.filter(function(x) { return spDiff(x.dt, today) >= 1; });
    const trackSubs = subjects.filter(function(s) { return s.track === track; });

    let html = '<div class="sp-top"><label>مسارك:</label><select id="sp-track" onchange="spSetTrack(this.value)"><option value="انتظام"' + (track === 'انتظام' ? ' selected' : '') + '>انتظام</option><option value="انتساب"' + (track === 'انتساب' ? ' selected' : '') + '>انتساب</option></select></div>';

    if (!upcoming.length) {
        html += '<p class="gen-note">مفيش امتحان قادم بعد النهاردة في المواعيد المسجلة. لما الأدمن يضيف مواعيد جديدة الجدول هيظهر هنا.</p>';
        el.innerHTML = html;
        return;
    }

    const firstEx = upcoming[0];
    const lastDay = new Date(firstEx.dt.getTime() - DAY);
    lastDay.setHours(0, 0, 0, 0);
    const endIso = spIso(lastDay);
    let st = lsGet(uk('kh_sp_start_'), null);
    if (!st || st.end !== endIso) { st = { end: endIso, start: spIso(today) }; lsPut(uk('kh_sp_start_'), st); }
    let start = spParse(st.start);
    if (spDiff(today, start) < 0) start = today;
    const nDays = spDiff(lastDay, start) + 1;
    const todayIdx = spDiff(today, start);

    // ربط الامتحانات بالمواد
    const rows = upcoming.map(function(x) {
        let sub = null;
        if (map[x.n]) sub = trackSubs.find(function(s) { return String(s.id) === String(map[x.n]); }) || null;
        if (!sub) sub = spMatch(x.n, trackSubs);
        return { ex: x, sub: sub };
    });

    html += '<div class="sp-sum">أول امتحان: <b>' + esc(firstEx.n) + '</b> يوم ' + esc(spLabel(firstEx.dt)) + ' (باقي ' + spDiff(firstEx.dt, today) + ' يوم). الخطة بتغطي الأيام من ' + esc(spLabel(start)) + ' لحد ' + esc(spLabel(lastDay)) + '.</div>';
    if (E.usedDefault) html += '<p class="gen-note">استخدمنا جدول امتحانات يناير 2027. الأدمن يقدر يعدل المواعيد من لوحة الأدمن.</p>';

    // ترتيب المحاضرات حسب موعد امتحان المادة
    const flat = [];
    rows.forEach(function(r) {
        if (!r.sub) return;
        const ls = (spIdx || []).filter(function(x) { return String(x.s) === String(r.sub.id); })
            .sort(function(a, b) { return (a.o || Number(a.i) || 0) - (b.o || Number(b.i) || 0); });
        ls.forEach(function(x) { flat.push({ ex: r.ex, sub: r.sub, lec: x }); });
    });
    const total = flat.length;
    const done = flat.filter(function(f) { return isStudied(f.lec.i); }).length;

    // الربط
    html += '<details class="sp-map"><summary>ربط المواد بالامتحانات' + (rows.some(function(r) { return !r.sub; }) ? ' ⚠️ فيه مادة مش مربوطة' : '') + '</summary>' +
        rows.map(function(r, i) {
            return '<div class="sp-map-row"><span>' + esc(r.ex.n) + '</span><select onchange="spSetMap(' + i + ', this.value)"><option value="">— اختر المادة —</option>' +
                trackSubs.map(function(s) { return '<option value="' + esc(s.id) + '"' + (r.sub && String(r.sub.id) === String(s.id) ? ' selected' : '') + '>' + esc(s.name) + '</option>'; }).join('') + '</select></div>';
        }).join('') + '</details>';
    spRows = rows;

    if (!total) {
        html += '<p class="gen-note">مفيش محاضرات للمواد دي لسه (أو الفهرس محتاج تحديث من الأدمن).</p>';
        el.innerHTML = html;
        return;
    }

    if (nDays < 1) {
        html += '<p class="gen-note">أول امتحان النهاردة أو بكرة، ركّز على المراجعة. ربنا معاك 🤲</p>';
        el.innerHTML = html;
        return;
    }

    const pct = Math.round(done / total * 100);
    html += '<div class="sp-prog">خلصت ' + done + ' من ' + total + ' محاضرة (' + pct + '%)<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div></div>';

    const review = nDays >= 6;
    const studyDays = review ? nDays - 1 : nDays;
    const days = [];
    for (let d = 0; d < nDays; d++) days.push([]);
    flat.forEach(function(f, i) { days[Math.min(studyDays - 1, Math.floor(i * studyDays / total))].push(f); });

    const overdue = [];
    for (let d = 0; d < Math.min(todayIdx, nDays); d++) days[d].forEach(function(f) { if (!isStudied(f.lec.i)) overdue.push(f); });

    function itemsHtml(list) {
        let out = '', cur = null;
        list.forEach(function(f) {
            if (cur !== f.sub.id) { cur = f.sub.id; out += '<div class="sp-sub">' + esc(f.sub.name) + '</div>'; }
            const on = isStudied(f.lec.i);
            out += '<div class="sp-it' + (on ? ' on' : '') + '"><button class="sp-ck" onclick="spToggle(\'' + esc(f.lec.i) + '\')">' + (on ? '✅' : '⬜') + '</button><button class="sp-t" onclick="openLectureById(\'' + esc(f.sub.id) + '\',\'' + esc(f.lec.i) + '\')">' + esc(f.lec.t) + '</button></div>';
        });
        return out;
    }

    if (overdue.length) html += '<div class="sp-day late"><div class="sp-dh">⏰ متأخر عليك (' + lecWord(overdue.length) + ')</div>' + itemsHtml(overdue) + '</div>';

    for (let d = Math.max(0, todayIdx); d < nDays; d++) {
        const dt = new Date(start.getTime() + d * DAY);
        const isToday = d === todayIdx;
        if (review && d === nDays - 1) {
            html += '<div class="sp-day' + (isToday ? ' today' : '') + '"><div class="sp-dh">🔁 يوم المراجعة — ' + esc(spLabel(dt)) + '</div><p class="gen-note">راجع المواد اللي امتحانها أقرب والمحاضرات المهمة والأسئلة اللي غلطت فيها.</p></div>';
            continue;
        }
        const list = days[d];
        html += '<div class="sp-day' + (isToday ? ' today' : '') + '"><div class="sp-dh">' + (isToday ? '📌 النهاردة — ' : 'اليوم ' + (d + 1) + ' — ') + esc(spLabel(dt)) + ' <small>(' + lecWord(list.length) + ')</small></div>' + (list.length ? itemsHtml(list) : '<p class="gen-note">يوم راحة 😌</p>') + '</div>';
    }
    html += '<h4 class="sp-ex-h">مواعيد الامتحانات</h4><div class="sp-exams">' + upcoming.map(function(x) {
        return '<div><span>' + esc(x.n) + '</span><b>' + esc(spLabel(x.dt)) + '</b></div>';
    }).join('') + '</div>';
    el.innerHTML = html;
}

let spRows = [];
function spSetTrack(v) { lsPut(uk('kh_sp_track_'), v); spRender(); }
function spSetMap(i, sid) {
    const r = spRows[i];
    if (!r) return;
    const map = lsGet(uk('kh_sp_map_'), {});
    if (sid) map[r.ex.n] = sid; else delete map[r.ex.n];
    lsPut(uk('kh_sp_map_'), map);
    spRender();
}
function spToggle(id) {
    const y = window.scrollY;
    toggleStudied(id);
    spRender();
    window.scrollTo(0, y);
}

async function seedExams() {
    if (!isAdminNow()) return;
    if (!confirm('تسجيل جدول امتحانات يناير 2027 كمواعيد للموقع؟ (هيستبدل المواعيد الحالية)')) return;
    if (await patchHome({ exams: DEFAULT_EXAMS.map(function(x) { return { n: x.n, d: x.d }; }) })) toast('تم تسجيل مواعيد الامتحانات ✅');
}

// ---------- رسائل الطلاب للأدمن ----------
function openContact() {
    if (!currentUser) { openAuthModal(); return; }
    genModal('راسل الإدارة', '<p class="gen-note">اكتب سؤالك أو مشكلتك أو اقتراحك، وهيوصل للأدمن.</p>' +
        '<textarea id="msg-text" rows="5" maxlength="500" placeholder="اكتب رسالتك هنا..."></textarea>' +
        '<div class="gen-note" id="msg-cnt">0 / 500</div>' +
        '<button class="btn-submit" id="msg-send" onclick="sendMessage()">إرسال</button>');
    const t = $('msg-text');
    t.addEventListener('input', function() { $('msg-cnt').textContent = t.value.length + ' / 500'; });
}
async function sendMessage() {
    const text = $('msg-text').value.trim();
    if (text.length < 3) { alert('اكتب رسالة أطول شوية.'); return; }
    const last = lsGet(uk('kh_msg_at_'), 0);
    if (Date.now() - last < 30000) { alert('استنى شوية قبل ما تبعت رسالة تانية.'); return; }
    const btn = $('msg-send'); btn.disabled = true;
    try {
        const id = String(Date.now()) + '_' + currentUser.uid.slice(0, 6);
        await setDoc(doc(db, 'messages', id), { uid: currentUser.uid, name: currentUser.name || '', email: currentUser.email || '', text: text.slice(0, 500), at: Date.now() });
        lsPut(uk('kh_msg_at_'), Date.now());
        closeModal('gen-modal');
        toast('وصلت رسالتك للإدارة ✅');
    } catch (e) { btn.disabled = false; showErr(e, 'إرسال الرسالة'); }
}
async function openMessagesAdmin() {
    if (!isAdminNow()) return;
    genModal('رسائل الطلاب', '<p class="gen-note">جاري التحميل...</p>');
    try {
        const snap = await getDocs(collection(db, 'messages'));
        const items = [];
        snap.forEach(function(d) { items.push(Object.assign({ id: d.id }, d.data())); });
        items.sort(function(a, b) { return (b.at || 0) - (a.at || 0); });
        $('gen-body').innerHTML = items.length ? items.map(function(m) {
            return '<div class="rep-item" style="text-align:right"><b>' + esc(m.name || 'طالب') + '</b> <small dir="ltr">' + esc(m.email || '') + '</small><div class="gen-note">' + esc(timeAgo(m.at)) + '</div><p style="white-space:pre-wrap;margin:.4rem 0">' + esc(m.text) + '</p><button class="btn-track-secondary danger" data-del="' + esc(m.id) + '">مسح</button></div>';
        }).join('') : '<p class="gen-note">مفيش رسائل.</p>';
        $('gen-body').querySelectorAll('[data-del]').forEach(function(b) {
            b.onclick = async function() {
                try { await deleteDoc(doc(db, 'messages', b.dataset.del)); b.closest('.rep-item').remove(); } catch (e) { showErr(e, 'الحذف'); }
            };
        });
    } catch (e) { $('gen-body').innerHTML = ''; showErr(e, 'تحميل الرسائل'); }
}

window.dismissNew = dismissNew;
window.resumeLast = resumeLast;
window.spSetTrack = spSetTrack;
window.spSetMap = spSetMap;
window.spToggle = spToggle;
window.seedExams = seedExams;
window.openContact = openContact;
window.sendMessage = sendMessage;
window.openMessagesAdmin = openMessagesAdmin;
window.openLectureById = openLectureById;

// ==========================================================
//  التحديث 4: المجتمع (دردشة جماعية) + إدارة الطلاب والحظر
// ==========================================================
let chatOpen = false, chatUnsub = null, chatBanned = false, chatHideTimer = null, chatLastSend = 0, chatLastDocs = [];

// ---------- فلتر الكلام ----------
const CHAT_BAD = ['كس', 'كسم', 'كسمك', 'كسامك', 'كسختك', 'زب', 'زبي', 'طيز', 'نيك', 'انيك', 'نيكه', 'خول', 'عرص', 'معرص', 'شرموط', 'شرموطه', 'منيوك', 'متناك', 'قحبه', 'قحبة', 'عاهره', 'ابن الكلب', 'ولاد الكلب', 'يا كلب', 'يلعن', 'لعنه', 'fuck', 'shit', 'bitch', 'sex', 'porn', 'dick', 'ass', 'pussy', 'nude'];
function chatNorm(t) {
    return normAr(String(t)).replace(/[ً-ٟـ]/g, '').replace(/[^؀-ۿa-z0-9\s]/g, ' ').replace(/(.)\1{2,}/g, '$1').replace(/\s+/g, ' ').trim();
}
function chatBad(text) {
    const raw = String(text);
    if (/(https?:\/\/|www\.|\.com|\.net|\.org|\.me\b|t\.me|wa\.me|bit\.ly|@\w{3,})/i.test(raw)) return 'link';
    if (/(\d[\s\-.]*){9,}/.test(raw.replace(/[٠-٩]/g, function(d) { return String(d.charCodeAt(0) - 1632); }))) return 'phone';
    const n = chatNorm(raw);
    // دمج الحروف المنفصلة (ك س م / ك.س.م) في كلمة واحدة
    const toks = [];
    n.split(' ').forEach(function(w) {
        if (w.length === 1 && toks.length && toks[toks.length - 1].single) { toks[toks.length - 1].t += w; }
        else toks.push({ t: w, single: w.length === 1 });
    });
    const toks2 = toks.map(function(x) { return x.t; }).concat(n.split(' '));
    const squashed = n.replace(/\s/g, '');
    for (let i = 0; i < CHAT_BAD.length; i++) {
        const w = chatNorm(CHAT_BAD[i]);
        if (!w) continue;
        if (w.indexOf(' ') !== -1) { if (n.indexOf(w) !== -1) return 'word'; continue; }
        if (toks2.indexOf(w) !== -1) return 'word';
        if (w.length >= 5 && squashed.indexOf(w) !== -1) return 'word';
    }
    return '';
}

// ---------- حالة الدردشة (مفتوحة/مقفولة) ----------
function updateChatBtn() {
    const b = $('btn-toggle-chat');
    if (b) b.innerHTML = chatOpen ? '<i class="fa-solid fa-comments"></i> الدردشة: مفتوحة (اضغط للقفل)' : '<i class="fa-solid fa-comment-slash"></i> الدردشة: مقفولة (اضغط للفتح)';
    if (b) b.classList.toggle('gold', chatOpen);
}
async function toggleChat() {
    const next = !chatOpen;
    if (!confirm(next ? 'فتح الدردشة للطلاب؟' : 'قفل الدردشة؟ الطلاب مش هيقدروا يكتبوا.')) return;
    try { await setDoc(doc(db, 'meta', 'chat'), { open: next, at: Date.now() }); } catch (e) { showErr(e, 'تغيير حالة الدردشة'); }
}
try {
    onSnapshot(doc(db, 'meta', 'chat'), function(s) {
        chatOpen = !!(s.exists() && s.data().open);
        updateChatBtn();
        if (currentPageIsChat()) chatRefreshState();
    }, function(e) { console.error('Chat doc error:', e); });
} catch (e) { console.error(e); }
function currentPageIsChat() { const c = $('chat'); return !!c && c.style.display !== 'none'; }

// ---------- الحظر ----------
async function checkBan() {
    chatBanned = false;
    if (!currentUser || currentUser.isAdmin) return;
    try {
        const s = await getDoc(doc(db, 'bans', currentUser.uid));
        if (s.exists()) {
            const t = s.data().type;
            if (t === 'site') {
                alert('تم حظر حسابك من الموقع. تواصل مع الإدارة لو ده بالغلط.');
                await logout();
                return;
            }
            chatBanned = true;
        }
    } catch (e) { console.error('Ban check error:', e); }
}

// ---------- صفحة المجتمع ----------
function chatRefreshState() {
    const st = $('chat-state'), inp = $('chat-in'), btn = $('chat-send');
    if (!st) return;
    const canWrite = chatOpen || (currentUser && currentUser.isAdmin);
    let msg = '';
    if (chatBanned) msg = '🚫 تم منعك من الدردشة.';
    else if (!canWrite) msg = '🔒 الدردشة مقفولة حالياً. هتتفتح قريب.';
    st.textContent = msg;
    st.style.display = msg ? 'block' : 'none';
    const dis = chatBanned || !canWrite;
    if (inp) inp.disabled = dis;
    if (btn) btn.disabled = dis;
}
function chatOpenPage() {
    if (!currentUser) { openAuthModal(); return; }
    showPage('chat');
}
async function chatEnter() {
    chatRefreshState();
    await checkBan();
    chatRefreshState();
    if (chatBanned) { $('chat-list').innerHTML = ''; return; }
    chatSubscribe();
}
function chatSubscribe() {
    chatStop();
    const list = $('chat-list');
    if (list) list.innerHTML = '<p class="gen-note">جاري التحميل...</p>';
    try {
        const q = query(collection(db, 'chat'), orderBy('at', 'desc'), limit(40));
        chatUnsub = onSnapshot(q, function(snap) {
            const arr = [];
            snap.forEach(function(d) { arr.push(Object.assign({ id: d.id }, d.data())); });
            arr.sort(function(a, b) { return (a.at || 0) - (b.at || 0); });
            chatLastDocs = arr;
            chatRender();
        }, function(e) {
            console.error('Chat error:', e);
            if (list) list.innerHTML = '<p class="gen-note">' + (e && e.code === 'permission-denied' ? 'مفيش صلاحية لعرض الدردشة دلوقتي (ممكن تكون اتقفلت أو اتمنعت).' : 'تعذر تحميل الدردشة.') + '</p>';
        });
    } catch (e) { console.error(e); }
}
function chatStop() {
    if (chatUnsub) { try { chatUnsub(); } catch (e) {} chatUnsub = null; }
    clearTimeout(chatHideTimer);
}
function chatRender() {
    const list = $('chat-list');
    if (!list) return;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    const me = currentUser ? currentUser.uid : '';
    const admin = !!(currentUser && currentUser.isAdmin);
    if (!chatLastDocs.length) { list.innerHTML = '<p class="gen-note">مفيش رسائل لسه. ابدأ أنت الكلام 👋</p>'; return; }
    list.innerHTML = chatLastDocs.map(function(m) {
        const mine = m.uid === me;
        const t = new Date(m.at || Date.now());
        const hh = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
        let tools = '';
        if (admin) tools = '<span class="cm-tools"><button data-del="' + esc(m.id) + '" title="مسح">🗑</button><button data-ban="' + esc(m.uid) + '" data-n="' + esc(m.name || '') + '" title="منع من الدردشة">🚫</button></span>';
        else if (mine) tools = '<span class="cm-tools"><button data-del="' + esc(m.id) + '" title="مسح">🗑</button></span>';
        else tools = '<span class="cm-tools"><button data-rep="' + esc(m.id) + '" title="بلّغ">⚑</button></span>';
        return '<div class="cm ' + (mine ? 'me' : 'other') + '"><div class="cm-name">' + esc(m.name || 'طالب') + '</div><div class="cm-text">' + esc(m.text) + '</div><div class="cm-meta"><span>' + hh + '</span>' + tools + '</div></div>';
    }).join('');
    list.querySelectorAll('[data-del]').forEach(function(b) { b.onclick = function() { chatDelete(b.dataset.del); }; });
    list.querySelectorAll('[data-ban]').forEach(function(b) { b.onclick = function() { adminBan(b.dataset.ban, b.dataset.n, 'chat'); }; });
    list.querySelectorAll('[data-rep]').forEach(function(b) { b.onclick = function() { chatReport(b.dataset.rep); }; });
    if (nearBottom) list.scrollTop = list.scrollHeight;
}
async function chatSend() {
    const inp = $('chat-in');
    const text = inp.value.trim();
    if (!currentUser) return;
    if (!text) return;
    if (chatBanned) { toast('انت ممنوع من الدردشة'); return; }
    if (!chatOpen && !currentUser.isAdmin) { toast('الدردشة مقفولة حالياً'); return; }
    if (!currentUser.isAdmin) {
        if (Date.now() - chatLastSend < 5000) { toast('استنى 5 ثواني بين الرسائل'); return; }
        const bad = chatBad(text);
        if (bad) { toast(bad === 'word' ? 'رسالتك فيها كلام مش مسموح بيه' : 'ممنوع الروابط وأرقام التليفونات هنا'); return; }
    }
    chatLastSend = Date.now();
    const btn = $('chat-send'); btn.disabled = true;
    try {
        const id = String(Date.now()) + '_' + currentUser.uid.slice(0, 6);
        await setDoc(doc(db, 'chat', id), { uid: currentUser.uid, name: (currentUser.isAdmin ? 'الأدمن 👑' : currentUser.name).slice(0, 60), text: text.slice(0, 250), at: Date.now() });
        inp.value = '';
        const list = $('chat-list'); if (list) list.scrollTop = list.scrollHeight;
    } catch (e) {
        if (e && e.code === 'permission-denied') toast('مش مسموح ترسل دلوقتي');
        else showErr(e, 'إرسال الرسالة');
    }
    btn.disabled = false; inp.focus();
}
async function chatDelete(id) {
    if (!confirm('مسح الرسالة؟')) return;
    try { await deleteDoc(doc(db, 'chat', id)); } catch (e) { showErr(e, 'مسح الرسالة'); }
}
async function chatReport(id) {
    const m = chatLastDocs.find(function(x) { return x.id === id; });
    if (!m || !currentUser) return;
    if (!confirm('تبلّغ الإدارة عن الرسالة دي؟')) return;
    try {
        await setDoc(doc(db, 'messages', String(Date.now()) + '_' + currentUser.uid.slice(0, 6)), { uid: currentUser.uid, name: currentUser.name || '', email: currentUser.email || '', text: ('🚩 بلاغ عن رسالة في الدردشة\nمن: ' + (m.name || '') + ' (' + m.uid + ')\nالنص: ' + m.text).slice(0, 500), at: Date.now() });
        toast('وصل بلاغك للإدارة 🙏');
    } catch (e) { showErr(e, 'إرسال البلاغ'); }
}
document.addEventListener('visibilitychange', function() {
    if (!currentPageIsChat()) return;
    if (document.hidden) { clearTimeout(chatHideTimer); chatHideTimer = setTimeout(chatStop, 90000); }
    else { clearTimeout(chatHideTimer); if (!chatUnsub && !chatBanned) chatSubscribe(); }
});

// ---------- إدارة الطلاب (الأدمن) ----------
let auUsers = [], auBans = {};
async function openAdminUsers() {
    if (!isAdminNow()) return;
    genModal('إدارة الطلاب', '<p class="gen-note">جاري تحميل الأسامي...</p>');
    try {
        const us = await getDocs(collection(db, 'users'));
        auUsers = [];
        us.forEach(function(d) { const x = d.data(); auUsers.push({ uid: d.id, name: x.name || '', email: x.email || '', at: x.createdAt || 0 }); });
        const bs = await getDocs(collection(db, 'bans'));
        auBans = {};
        bs.forEach(function(d) { auBans[d.id] = d.data(); });
        auUsers.sort(function(a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); });
        $('gen-body').innerHTML = '<input id="au-q" type="text" placeholder="ابحث بالاسم أو الإيميل..." style="width:100%;margin-bottom:.6rem"><div class="gen-note" id="au-cnt"></div><div id="au-list"></div>';
        $('au-q').addEventListener('input', auRender);
        auRender();
    } catch (e) { $('gen-body').innerHTML = ''; showErr(e, 'تحميل الطلاب'); }
}
function auRender() {
    const q = chatNorm($('au-q').value);
    const rows = auUsers.filter(function(u) { return !q || chatNorm(u.name).indexOf(q) !== -1 || String(u.email).toLowerCase().indexOf(q) !== -1; });
    $('au-cnt').textContent = 'المسجلين: ' + auUsers.length + ' | المحظورين: ' + Object.keys(auBans).length + (q ? ' | النتائج: ' + rows.length : '');
    $('au-list').innerHTML = rows.slice(0, 80).map(function(u) {
        const b = auBans[u.uid];
        const tag = b ? '<span class="au-tag">' + (b.type === 'site' ? '⛔ محظور من الموقع' : '🚫 ممنوع من الدردشة') + '</span>' : '';
        const btns = b ? '<button class="au-b" data-a="un" data-u="' + esc(u.uid) + '">فك الحظر</button>' : '<button class="au-b" data-a="chat" data-u="' + esc(u.uid) + '">منع من الدردشة</button><button class="au-b red" data-a="site" data-u="' + esc(u.uid) + '">حظر من الموقع</button>';
        return '<div class="au-row"><div class="au-n"><b>' + esc(u.name || 'بدون اسم') + '</b>' + tag + (u.email ? '<small dir="ltr">' + esc(u.email) + '</small>' : '') + '</div><div class="au-btns">' + btns + '</div></div>';
    }).join('') + (rows.length > 80 ? '<p class="gen-note">اكتب في البحث عشان تضيّق النتائج (ظاهر أول 80).</p>' : '');
    $('au-list').querySelectorAll('[data-a]').forEach(function(b) {
        b.onclick = function() {
            const u = auUsers.find(function(x) { return x.uid === b.dataset.u; });
            if (b.dataset.a === 'un') adminUnban(u.uid, u.name);
            else adminBan(u.uid, u.name, b.dataset.a);
        };
    });
}
async function adminBan(uid, name, type) {
    if (!isAdminNow()) return;
    const label = type === 'site' ? 'تحظره من الموقع كله' : 'تمنعه من الدردشة';
    if (!confirm('متأكد إنك عايز ' + label + ': ' + (name || uid) + '؟')) return;
    try {
        await setDoc(doc(db, 'bans', uid), { type: type, name: name || '', at: Date.now() });
        auBans[uid] = { type: type };
        toast('تم ✅');
        if ($('au-list')) auRender();
    } catch (e) { showErr(e, 'الحظر'); }
}
async function adminUnban(uid, name) {
    if (!isAdminNow()) return;
    try {
        await deleteDoc(doc(db, 'bans', uid));
        delete auBans[uid];
        toast('اتفك الحظر ✅');
        if ($('au-list')) auRender();
    } catch (e) { showErr(e, 'فك الحظر'); }
}

window.chatSend = chatSend;
window.chatOpenPage = chatOpenPage;
window.toggleChat = toggleChat;
window.openAdminUsers = openAdminUsers;
window.chatBad = chatBad;
