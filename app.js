    // Keep the learning hub interactive even when opened as a local HTML file.
    // Firebase modules are loaded only when a real Firebase project is configured.
    let initializeApp, getApps, deleteApp, getAuth, GoogleAuthProvider,
        signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword,
        updateProfile, sendPasswordResetEmail, onAuthStateChanged, signOut,
        getFirestore, doc, getDoc, setDoc, serverTimestamp;

    lucide.createIcons();

    /* ----------------------------------------------------------
       1. TOAST NOTIFICATIONS & CLIPBOARD HELPER
    ---------------------------------------------------------- */
    function showToast(message, type = 'info') {
      const container = document.getElementById('toast-container');
      const toast = document.createElement('div');
      const style = type === 'success'
        ? 'bg-emerald-600 text-white border-emerald-500'
        : type === 'error'
        ? 'bg-rose-600 text-white border-rose-500'
        : 'bg-slate-950 text-white border-slate-800';
      toast.className = `pointer-events-auto px-4 py-3 rounded-2xl border shadow-xl text-xs sm:text-sm font-bold transition-all duration-300 translate-y-2 opacity-0 ${style}`;
      toast.textContent = message;
      container.appendChild(toast);
      requestAnimationFrame(() => toast.classList.remove('translate-y-2', 'opacity-0'));
      setTimeout(() => {
        toast.classList.add('translate-y-2', 'opacity-0');
        setTimeout(() => toast.remove(), 300);
      }, 3600);
    }
    window.showToast = showToast;

    function copyTextFallback(text, msg) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(msg, 'success');
      } catch (e) {
        showToast('Unable to copy automatically.');
      }
      document.body.removeChild(ta);
    }

    /* ----------------------------------------------------------
       2. DARK / LIGHT THEME TOGGLE
    ---------------------------------------------------------- */
    const htmlEl = document.documentElement;
    function toggleTheme() {
      htmlEl.classList.toggle('dark');
    }
    window.toggleTheme = toggleTheme;
    document.getElementById('landing-theme-btn').addEventListener('click', toggleTheme);

    /* ----------------------------------------------------------
       3. FIREBASE INITIALIZATION (ENVIRONMENT + CUSTOM .COM CONFIG)
    ---------------------------------------------------------- */
    const appId = typeof __app_id !== 'undefined' ? __app_id : 'sat-warriors-hub';

    // Default placeholder config (automatically overridden if __firebase_config is present or user pastes keys)
    const FALLBACK_FIREBASE_CONFIG = {
      apiKey: "",
      authDomain: "",
      projectId: "",
      storageBucket: "",
      messagingSenderId: "",
      appId: ""
    };

    let firebaseApp = null;
    let auth = null;
    let db = null;
    let googleProvider = null;
    let firebaseReady = false;
    let currentUser = null;

    function resolveFirebaseConfig() {
      if (window.__CUSTOM_FIREBASE_CONFIG__ && window.__CUSTOM_FIREBASE_CONFIG__.apiKey) {
        return window.__CUSTOM_FIREBASE_CONFIG__;
      }
      if (typeof __firebase_config !== 'undefined' && __firebase_config) {
        try {
          const parsed = typeof __firebase_config === 'string' ? JSON.parse(__firebase_config) : __firebase_config;
          if (parsed && parsed.apiKey) return parsed;
        } catch (err) {
          console.warn('Could not parse __firebase_config', err);
        }
      }
      if (FALLBACK_FIREBASE_CONFIG.apiKey) {
        return FALLBACK_FIREBASE_CONFIG;
      }
      return null;
    }

    async function initFirebaseEngine() {
      const cfg = resolveFirebaseConfig();
      if (!cfg) {
        firebaseReady = false;
        return false;
      }

      try {
        const appSdk = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js");
        const authSdk = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js");
        const storeSdk = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js");
        ({ initializeApp, getApps, deleteApp } = appSdk);
        ({ getAuth, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
           createUserWithEmailAndPassword, updateProfile, sendPasswordResetEmail,
           onAuthStateChanged, signOut } = authSdk);
        ({ getFirestore, doc, getDoc, setDoc, serverTimestamp } = storeSdk);
        if (getApps().length > 0) {
          for (const existing of getApps()) {
            await deleteApp(existing);
          }
        }
        firebaseApp = initializeApp(cfg);
        auth = getAuth(firebaseApp);
        db = getFirestore(firebaseApp);
        googleProvider = new GoogleAuthProvider();
        googleProvider.setCustomParameters({ prompt: 'select_account' });
        firebaseReady = true;

        onAuthStateChanged(auth, async (user) => {
          currentUser = user;
          updateLandingAuthUI();
          if (user && !user.isAnonymous) {
            await loadUserCloudData(user);
            enterWorkspace();
          }
        });
        return true;
      } catch (err) {
        console.error('Firebase init error:', err);
        firebaseReady = false;
        return false;
      }
    }

    /* ----------------------------------------------------------
       4. FIRESTORE USER PROFILE & PROGRESS SYNC (STRICT PATH RULE 1)
    ---------------------------------------------------------- */
    function getUserDocRef(uid) {
      return doc(db, 'artifacts', appId, 'users', uid, 'sat_profile', 'main');
    }

    async function saveUserCloudData(partialData = {}) {
      if (!firebaseReady || !db || !currentUser || currentUser.isAnonymous) return;
      try {
        const ref = getUserDocRef(currentUser.uid);
        await setDoc(ref, {
          name: currentUser.displayName || currentUser.email?.split('@')[0] || 'SAT Warrior',
          email: currentUser.email || '',
          photoURL: currentUser.photoURL || '',
          streak: streak,
          loggedDate: loggedToday ? new Date().toDateString() : '',
          rwScore: parseInt(rwSlider.value, 10),
          mathScore: parseInt(mathSlider.value, 10),
          bestQuizScore: bestQuizScore,
          updatedAt: serverTimestamp(),
          ...partialData
        }, { merge: true });
      } catch (err) {
        console.warn('Cloud sync skipped:', err.message);
      }
    }

    async function loadUserCloudData(user) {
      if (!firebaseReady || !db || !user || user.isAnonymous) return;
      try {
        const ref = getUserDocRef(user.uid);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.streak === 'number') streak = data.streak;
          if (data.loggedDate === new Date().toDateString()) loggedToday = true;
          if (typeof data.rwScore === 'number') rwSlider.value = data.rwScore;
          if (typeof data.mathScore === 'number') mathSlider.value = data.mathScore;
          if (typeof data.bestQuizScore === 'number') bestQuizScore = data.bestQuizScore;
          renderStreak();
          updateCalculator();
        } else {
          await saveUserCloudData({ createdAt: serverTimestamp() });
        }
      } catch (err) {
        console.warn('Could not fetch cloud profile:', err.message);
      }
    }

    /* ----------------------------------------------------------
       5. VIEW SWITCHING & REAL GOOGLE / EMAIL AUTH HANDLERS
    ---------------------------------------------------------- */
    const landingView = document.getElementById('landing-view');
    const authView = document.getElementById('auth-view');
    const workspaceView = document.getElementById('workspace-view');
    const firebaseSetupModal = document.getElementById('firebase-setup-modal');

    let authMode = 'signup';

    function hideAllViews() {
      landingView.classList.add('hidden');
      authView.classList.add('hidden');
      workspaceView.classList.add('hidden');
    }

    function showLandingView() {
      hideAllViews();
      landingView.classList.remove('hidden');
      updateLandingAuthUI();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.showLandingView = showLandingView;

    function openAuthView(mode = 'signin') {
      if (currentUser && !currentUser.isAnonymous) {
        enterWorkspace();
        return;
      }
      hideAllViews();
      authView.classList.remove('hidden');
      switchAuthMode(mode);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.openAuthView = openAuthView;

    function enterDemoWorkspace() {
      const nameInput = document.getElementById('auth-fullname');
      const emailInput = document.getElementById('auth-email');
      const typedName = (nameInput?.value || '').trim();
      const typedEmail = (emailInput?.value || '').trim();
      const displayName = typedName || (typedEmail.includes('@') ? typedEmail.split('@')[0] : 'SAT Warrior');
      currentUser = {
        uid: 'local-demo-user',
        displayName,
        email: typedEmail || 'demo@satwarriors.local',
        photoURL: '',
        isAnonymous: false,
        isDemo: true
      };
      updateLandingAuthUI();
      hideAllViews();
      workspaceView.classList.remove('hidden');
      populateUserWorkspace();
      showToast('Demo rejimida kirdingiz. Bu haqiqiy Google akkaunt autentifikatsiyasi emas.', 'success');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.enterDemoWorkspace = enterDemoWorkspace;

    function enterWorkspace() {
      if (!currentUser || currentUser.isAnonymous) {
        openAuthView('signin');
        return;
      }
      hideAllViews();
      workspaceView.classList.remove('hidden');
      populateUserWorkspace();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.enterWorkspace = enterWorkspace;

    function updateLandingAuthUI() {
      const guestActions = document.getElementById('landing-guest-actions');
      const userActions = document.getElementById('landing-user-actions');
      if (currentUser && !currentUser.isAnonymous) {
        guestActions.classList.add('hidden');
        userActions.classList.remove('hidden');
        userActions.classList.add('flex');
      } else {
        guestActions.classList.remove('hidden');
        userActions.classList.add('hidden');
        userActions.classList.remove('flex');
      }
    }

    function populateUserWorkspace() {
      if (!currentUser) return;
      const displayName = currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : 'SAT Warrior');
      const firstName = displayName.split(' ')[0];
      const initials = displayName
        .split(' ')
        .map(p => p[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

      document.getElementById('ws-greeting').textContent = `Good Morning, ${firstName}!`;
      document.getElementById('sidebar-username').textContent = displayName;
      document.getElementById('sidebar-email').textContent = currentUser.email || 'Google Account';

      const photoEl = document.getElementById('sidebar-photo');
      const avatarEl = document.getElementById('sidebar-avatar');
      if (currentUser.photoURL) {
        photoEl.src = currentUser.photoURL;
        photoEl.alt = displayName;
        photoEl.classList.remove('hidden');
        avatarEl.classList.add('hidden');
      } else {
        photoEl.classList.add('hidden');
        avatarEl.classList.remove('hidden');
        avatarEl.textContent = initials || 'SW';
      }
    }

    function switchAuthMode(mode) {
      authMode = mode;
      const tabSignin = document.getElementById('tab-signin');
      const tabSignup = document.getElementById('tab-signup');
      const heading = document.getElementById('auth-heading');
      const subheading = document.getElementById('auth-subheading');
      const dividerText = document.getElementById('auth-divider-text');
      const fullNameWrap = document.getElementById('field-fullname-wrap');
      const confirmWrap = document.getElementById('field-confirm-wrap');
      const forgotBtn = document.getElementById('forgot-pw-btn');
      const submitBtn = document.getElementById('auth-submit-btn');
      const bottomPrompt = document.getElementById('auth-bottom-prompt');
      const bottomLink = document.getElementById('auth-bottom-link');
      const errorBox = document.getElementById('auth-error-box');

      errorBox.classList.add('hidden');

      if (mode === 'signup') {
        tabSignup.className = 'py-2.5 rounded-full text-sm font-bold transition-all bg-cobalt-600 text-white shadow-sm';
        tabSignin.className = 'py-2.5 rounded-full text-sm font-bold transition-all text-slate-600 dark:text-slate-300';
        heading.textContent = 'Create your account';
        subheading.textContent = 'Start your Digital SAT prep';
        dividerText.textContent = 'or sign up with email';
        fullNameWrap.classList.remove('hidden');
        confirmWrap.classList.remove('hidden');
        forgotBtn.classList.add('hidden');
        submitBtn.textContent = 'Create account';
        bottomPrompt.textContent = 'Already have an account?';
        bottomLink.textContent = 'Sign in';
      } else {
        tabSignin.className = 'py-2.5 rounded-full text-sm font-bold transition-all bg-cobalt-600 text-white shadow-sm';
        tabSignup.className = 'py-2.5 rounded-full text-sm font-bold transition-all text-slate-600 dark:text-slate-300';
        heading.textContent = 'Welcome back';
        subheading.textContent = 'Sign in to continue your SAT prep';
        dividerText.textContent = 'or sign in with email';
        fullNameWrap.classList.add('hidden');
        confirmWrap.classList.add('hidden');
        forgotBtn.classList.remove('hidden');
        submitBtn.textContent = 'Sign in';
        bottomPrompt.textContent = "Don't have an account?";
        bottomLink.textContent = 'Sign up';
      }
    }
    window.switchAuthMode = switchAuthMode;

    function toggleAuthMode() {
      switchAuthMode(authMode === 'signup' ? 'signin' : 'signup');
    }
    window.toggleAuthMode = toggleAuthMode;

    function togglePasswordVisibility(inputId, btn) {
      const input = document.getElementById(inputId);
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.innerHTML = isPassword
        ? '<i data-lucide="eye-off" class="w-4 h-4"></i>'
        : '<i data-lucide="eye" class="w-4 h-4"></i>';
      lucide.createIcons();
    }
    window.togglePasswordVisibility = togglePasswordVisibility;

    function formatFirebaseAuthError(err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user') return 'Google sign-in popup was closed before finishing.';
      if (code === 'auth/unauthorized-domain') return 'This domain is not authorized yet in Firebase Console → Authentication → Settings → Authorized domains.';
      if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Switch to "Sign in".';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'Invalid email or password. Please check and try again.';
      if (code === 'auth/weak-password') return 'Password should be at least 6–8 characters.';
      if (code === 'auth/operation-not-allowed') return 'Enable Google & Email/Password sign-in in Firebase Console → Authentication.';
      return err?.message || 'Authentication failed. Please check your Firebase configuration.';
    }

    // REAL GOOGLE OAUTH POPUP SIGN-IN
    async function signInWithRealGoogle() {
      const errorBox = document.getElementById('auth-error-box');
      errorBox.classList.add('hidden');

      if (!firebaseReady || !auth || !googleProvider) {
        openFirebaseSetupModal();
        showToast('Google orqali kirish hali ulanmagan. Firebase config ma’lumotlarini kiriting.', 'error');
        return;
      }

      const btnLabel = document.getElementById('google-btn-label');
      const originalText = btnLabel.textContent;
      btnLabel.textContent = 'Connecting to Google...';

      try {
        const result = await signInWithPopup(auth, googleProvider);
        const user = result.user;
        showToast(`Signed in with Google as ${user.displayName || user.email}!`, 'success');
      } catch (err) {
        errorBox.textContent = formatFirebaseAuthError(err);
        errorBox.classList.remove('hidden');
      } finally {
        btnLabel.textContent = originalText;
      }
    }
    window.signInWithRealGoogle = signInWithRealGoogle;

    // REAL EMAIL & PASSWORD SIGN-UP / SIGN-IN
    document.getElementById('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorBox = document.getElementById('auth-error-box');
      errorBox.classList.add('hidden');

      const fullName = document.getElementById('auth-fullname').value.trim();
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-password').value;
      const confirm = document.getElementById('auth-confirm').value;
      const submitBtn = document.getElementById('auth-submit-btn');

      if (!email || !email.includes('@')) {
        errorBox.textContent = 'Please enter a valid email address.';
        errorBox.classList.remove('hidden');
        return;
      }
      if (password.length < 8) {
        errorBox.textContent = 'Password must be at least 8 characters long.';
        errorBox.classList.remove('hidden');
        return;
      }

      if (!firebaseReady || !auth) {
        openFirebaseSetupModal();
        showToast('Email va Google login uchun avval Firebase loyihasini ulang.', 'error');
        return;
      }

      const prevBtnText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = authMode === 'signup' ? 'Creating account...' : 'Signing in...';

      try {
        if (authMode === 'signup') {
          if (!fullName) {
            throw { message: 'Please enter your full name.' };
          }
          if (password !== confirm) {
            throw { message: 'Passwords do not match. Please re-enter.' };
          }
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          await updateProfile(cred.user, { displayName: fullName });
          currentUser = cred.user;
          await saveUserCloudData({ name: fullName, email });
          showToast(`Account created! Welcome, ${fullName}!`, 'success');
          enterWorkspace();
        } else {
          const cred = await signInWithEmailAndPassword(auth, email, password);
          showToast(`Welcome back, ${cred.user.displayName || cred.user.email}!`, 'success');
        }
      } catch (err) {
        errorBox.textContent = formatFirebaseAuthError(err);
        errorBox.classList.remove('hidden');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = prevBtnText;
      }
    });

    // Password Reset via Firebase
    document.getElementById('forgot-pw-btn').addEventListener('click', async () => {
      const email = document.getElementById('auth-email').value.trim();
      if (!email || !email.includes('@')) {
        showToast('Enter your email address in the Email box first.');
        return;
      }
      if (!firebaseReady || !auth) {
        openFirebaseSetupModal();
        return;
      }
      try {
        await sendPasswordResetEmail(auth, email);
        showToast(`Password reset email sent to ${email}!`, 'success');
      } catch (err) {
        showToast(formatFirebaseAuthError(err), 'error');
      }
    });

    async function signOutUser() {
      if (firebaseReady && auth) {
        await signOut(auth);
      }
      currentUser = null;
      showToast('Signed out successfully.');
      showLandingView();
    }
    window.signOutUser = signOutUser;

    // Firebase Custom Config Modal Helpers (for .com deployment)
    function openFirebaseSetupModal() {
      firebaseSetupModal.classList.remove('hidden');
      firebaseSetupModal.classList.add('flex');
    }
    window.openFirebaseSetupModal = openFirebaseSetupModal;

    function closeFirebaseSetupModal() {
      firebaseSetupModal.classList.add('hidden');
      firebaseSetupModal.classList.remove('flex');
    }
    window.closeFirebaseSetupModal = closeFirebaseSetupModal;

    async function saveCustomFirebaseConfig() {
      const raw = document.getElementById('firebase-config-textarea').value.trim();
      try {
        // Allow pasting either pure JSON or JS object literal
        const cleaned = raw
          .replace(/^const\s+firebaseConfig\s*=\s*/i, '')
          .replace(/;$/, '')
          .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":');
        const parsed = JSON.parse(cleaned);
        if (!parsed.apiKey || !parsed.authDomain) {
          throw new Error('Missing apiKey or authDomain');
        }
        window.__CUSTOM_FIREBASE_CONFIG__ = parsed;
        const ok = await initFirebaseEngine();
        if (ok) {
          closeFirebaseSetupModal();
          showToast('Firebase connected! Click "Continue with Google" now.', 'success');
        } else {
          showToast('Firebase ulanmadI. Config qiymatlarini va internet/localhost yoki HTTPS ulanishini tekshiring.', 'error');
        }
      } catch (err) {
        showToast('Config formati noto‘g‘ri. Firebase Console’dan firebaseConfig obyektini to‘liq nusxalang.', 'error');
      }
    }
    window.saveCustomFirebaseConfig = saveCustomFirebaseConfig;

    /* ----------------------------------------------------------
       6. EXAM COUNTDOWN & STUDY STREAK TRACKER (CLOUD SYNCED)
    ---------------------------------------------------------- */
    const examSelect = document.getElementById('exam-date-select');
    function updateCountdown() {
      const diff = Math.max(0, new Date(examSelect.value).getTime() - Date.now());
      document.getElementById('cd-days').textContent = String(Math.floor(diff / 86400000)).padStart(2, '0');
      document.getElementById('cd-hours').textContent = String(Math.floor((diff / 3600000) % 24)).padStart(2, '0');
      document.getElementById('cd-mins').textContent = String(Math.floor((diff / 60000) % 60)).padStart(2, '0');
      document.getElementById('cd-secs').textContent = String(Math.floor((diff / 1000) % 60)).padStart(2, '0');
    }
    examSelect.addEventListener('change', updateCountdown);
    setInterval(updateCountdown, 1000);
    updateCountdown();

    let streak = 7;
    let loggedToday = false;

    function renderStreak() {
      document.getElementById('streak-count').textContent = `${streak} Day${streak === 1 ? '' : 's'}`;
      const btn = document.getElementById('checkin-btn');
      if (loggedToday) {
        btn.textContent = '✓ Logged';
        btn.className = 'px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-extrabold text-xs';
      }
      const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
      document.getElementById('streak-days-row').innerHTML = days.map((d, i) => `
        <div class="py-1 rounded-lg text-[10px] font-bold ${i < Math.min(7, streak) ? 'bg-gold-400/20 text-gold-300 border border-gold-400/40' : 'bg-navy-900 text-slate-500'}">${d}</div>
      `).join('');
    }
    document.getElementById('checkin-btn').addEventListener('click', async () => {
      if (loggedToday) return showToast('Already logged today! 🔥');
      streak += 1;
      loggedToday = true;
      renderStreak();
      await saveUserCloudData({ streak, loggedDate: new Date().toDateString() });
      showToast(`Study streak saved to your Google account (${streak} days)!`, 'success');
    });
    renderStreak();

    /* ----------------------------------------------------------
       7. SCORE CALCULATOR (CLOUD SYNCED)
    ---------------------------------------------------------- */
    const rwSlider = document.getElementById('rw-slider');
    const mathSlider = document.getElementById('math-slider');

    function updateCalculator() {
      const rw = parseInt(rwSlider.value, 10);
      const math = parseInt(mathSlider.value, 10);
      const total = rw + math;

      document.getElementById('rw-val').textContent = rw;
      document.getElementById('math-val').textContent = math;
      document.getElementById('total-score').textContent = total;
      document.getElementById('score-progress-bar').style.width = `${Math.max(4, ((total - 400) / 1200) * 100)}%`;

      const badge = document.getElementById('percentile-badge');
      const tierTitle = document.getElementById('tier-title');
      const tierDesc = document.getElementById('tier-desc');
      const mod2 = document.getElementById('module2-status');

      if (total >= 1530) {
        badge.textContent = 'Top 1% (99th+)';
        tierTitle.textContent = 'Ivy League, MIT/Stanford & Full-Ride Tier';
        tierDesc.textContent = 'Top 1% globally. Competitive for Ivy League universities and full-ride international merit scholarships.';
      } else if (total >= 1420) {
        badge.textContent = 'Top 4% (96th)';
        tierTitle.textContent = 'Top 30–50 Universities & Merit Scholarship Range';
        tierDesc.textContent = 'Strong contender for Top 30–50 US universities, merit scholarships, and flagship programs like NewUU.';
      } else {
        badge.textContent = total >= 1280 ? 'Top 13% (87th)' : 'Building Base';
        tierTitle.textContent = 'Core Strategy & Speed Optimization Phase';
        tierDesc.textContent = 'Mastering Desmos regression shortcuts and punctuation boundaries can quickly add +120 points.';
      }

      mod2.textContent = total >= 1220 ? 'Hard Module Unlocked ✓' : 'Easier Module Cap (~1220)';
      mod2.className = total >= 1220 ? 'font-bold text-emerald-400' : 'font-bold text-amber-400';
    }

    function setScorePreset(rw, math) {
      rwSlider.value = rw;
      mathSlider.value = math;
      updateCalculator();
      saveUserCloudData({ rwScore: rw, mathScore: math });
    }
    window.setScorePreset = setScorePreset;

    rwSlider.addEventListener('input', updateCalculator);
    mathSlider.addEventListener('input', updateCalculator);
    rwSlider.addEventListener('change', () => saveUserCloudData({ rwScore: parseInt(rwSlider.value, 10) }));
    mathSlider.addEventListener('change', () => saveUserCloudData({ mathScore: parseInt(mathSlider.value, 10) }));
    updateCalculator();

    /* ----------------------------------------------------------
       8. MINI PRACTICE QUIZ
    ---------------------------------------------------------- */
    const quizQuestions = [
      {
        domain: 'R&W • Boundaries',
        difficulty: 'Difficulty: Hard (Module 2)',
        passage: 'Marine biologist Dr. Sylvia Earle has spent over seven decades exploring Earth’s oceans, leading more than a hundred expeditions worldwide; ______ her advocacy has helped establish dozens of protected marine sanctuaries.',
        prompt: 'Which choice completes the text so that it conforms to the conventions of Standard English?',
        options: ['moreover,', 'moreover;', 'moreover', 'moreover—'],
        correct: 0,
        explanation: 'A semicolon precedes the conjunctive adverb "moreover" to join two independent clauses, and a comma must follow "moreover".'
      },
      {
        domain: 'Math • Linear Systems',
        difficulty: 'Difficulty: Medium-Hard',
        passage: 'In the xy-plane, the system of equations below has NO solution:\n  6x − 9y = 14\n  kx − 15y = 20',
        prompt: 'If k is a constant, what is the value of k?',
        options: ['9', '10', '12', '15'],
        correct: 1,
        explanation: 'Parallel lines have equal slope ratios: k / 6 = -15 / -9 → k / 6 = 5 / 3 → k = 10.'
      },
      {
        domain: 'R&W • Words in Context',
        difficulty: 'Difficulty: Hard (Module 2)',
        passage: 'Although early critics dismissed the architect’s use of raw, unadorned concrete as overly austere, later historians praised the material’s ______ quality, noting how its minimalist surfaces allowed natural light and shadow to define the interior space.',
        prompt: 'Which choice completes the text with the most logical and precise word?',
        options: ['ostentatious', 'unpretentious', 'precarious', 'convoluted'],
        correct: 1,
        explanation: '"Unpretentious" (modest, not attempting to impress with unnecessary ornament) matches "raw, unadorned" and "minimalist".'
      },
      {
        domain: 'Math • Quadratics',
        difficulty: 'Difficulty: Hard (Module 2)',
        passage: 'The quadratic function f is defined by f(x) = 2x² − 16x + c, where c is a constant. The graph of y = f(x) in the xy-plane has its vertex at (h, −5).',
        prompt: 'What is the value of c?',
        options: ['27', '29', '32', '37'],
        correct: 0,
        explanation: 'Vertex x-coordinate h = -b/(2a) = 16/4 = 4. Substitute x = 4: 2(16) - 16(4) + c = -5 → -32 + c = -5 → c = 27.'
      }
    ];

    let currentQ = 0;
    let quizScore = 0;
    let bestQuizScore = 0;
    let answeredCurrent = false;

    function renderQuizQuestion() {
      answeredCurrent = false;
      const nextBtn = document.getElementById('quiz-next-btn');
      const expEl = document.getElementById('q-explanation');
      nextBtn.disabled = true;
      expEl.classList.add('hidden');

      const q = quizQuestions[currentQ];
      document.getElementById('q-number').textContent = `Q${currentQ + 1} of 4`;
      document.getElementById('q-domain').textContent = q.domain;
      document.getElementById('q-difficulty').textContent = q.difficulty;
      const passageEl = document.getElementById('q-passage');
      passageEl.textContent = q.passage;
      passageEl.style.whiteSpace = 'pre-line';
      document.getElementById('q-prompt').textContent = q.prompt;

      const letters = ['A', 'B', 'C', 'D'];
      document.getElementById('q-options').innerHTML = q.options.map((opt, idx) => `
        <button type="button" onclick="selectQuizOption(${idx})"
          class="quiz-opt-btn w-full text-left p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:border-cobalt-600 bg-slate-50/70 dark:bg-navy-950 flex items-center gap-3 transition-all">
          <span class="w-7 h-7 rounded-lg bg-white dark:bg-navy-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-mono text-xs font-extrabold">${letters[idx]}</span>
          <span class="font-semibold text-sm">${opt}</span>
        </button>
      `).join('');
    }

    function selectQuizOption(idx) {
      if (answeredCurrent) return;
      answeredCurrent = true;
      document.getElementById('quiz-next-btn').disabled = false;

      const q = quizQuestions[currentQ];
      const isCorrect = idx === q.correct;
      if (isCorrect) {
        quizScore += 1;
        if (quizScore > bestQuizScore) bestQuizScore = quizScore;
        document.getElementById('quiz-score-badge').textContent = `${quizScore} / 4`;
      }

      document.querySelectorAll('.quiz-opt-btn').forEach((btn, i) => {
        btn.disabled = true;
        if (i === q.correct) btn.className = 'quiz-opt-btn w-full text-left p-3.5 rounded-2xl border-2 border-emerald-500 bg-emerald-500/10 flex items-center gap-3';
        else if (i === idx && !isCorrect) btn.className = 'quiz-opt-btn w-full text-left p-3.5 rounded-2xl border-2 border-rose-500 bg-rose-500/10 flex items-center gap-3';
        else btn.classList.add('opacity-50');
      });

      const expEl = document.getElementById('q-explanation');
      expEl.classList.remove('hidden');
      expEl.className = `rounded-2xl p-4 border text-xs sm:text-sm ${isCorrect ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200' : 'bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200'}`;
      expEl.innerHTML = `<strong>${isCorrect ? '✓ Correct!' : '✕ Incorrect.'}</strong> ${q.explanation}`;
    }
    window.selectQuizOption = selectQuizOption;

    document.getElementById('quiz-next-btn').addEventListener('click', async () => {
      if (currentQ < quizQuestions.length - 1) {
        currentQ += 1;
        renderQuizQuestion();
      } else {
        await saveUserCloudData({ bestQuizScore });
        showToast(`Diagnostic Complete! Score: ${quizScore}/4 synced to your account.`, 'success');
      }
    });

    document.getElementById('quiz-reset-btn').addEventListener('click', () => {
      currentQ = 0;
      quizScore = 0;
      document.getElementById('quiz-score-badge').textContent = '0 / 4';
      renderQuizQuestion();
    });
    renderQuizQuestion();

    /* ----------------------------------------------------------
       9. STRATEGY TABS, STUDY PLAN & CHEAT SHEET DOWNLOADS
    ---------------------------------------------------------- */
    document.querySelectorAll('.strategy-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const filter = tab.getAttribute('data-filter');
        document.querySelectorAll('.strategy-tab').forEach(t => {
          t.className = 'strategy-tab px-4 py-1.5 rounded-full text-xs font-bold text-slate-600 dark:text-slate-300';
        });
        tab.className = 'strategy-tab px-4 py-1.5 rounded-full text-xs font-extrabold bg-cobalt-600 text-white';
        document.querySelectorAll('.strategy-card').forEach(c => {
          c.classList.toggle('hidden', filter !== 'all' && c.getAttribute('data-category') !== filter);
        });
      });
    });

    let currentPlanText = '';
    function buildStudyPlan() {
      const target = document.getElementById('plan-target').value;
      const weeks = parseInt(document.getElementById('plan-weeks').value, 10);
      const step = Math.max(1, Math.floor(weeks / 4));
      const phases = [
        { tag: `Weeks 1–${step}`, title: 'Diagnostic & Grammar Rules', desc: 'Take Bluebook Test #1 + master punctuation boundaries.' },
        { tag: `Weeks ${step + 1}–${step * 2}`, title: 'Desmos Regression & Vocab', desc: 'Drill Desmos (~) regressions + 100 Module-2 words.' },
        { tag: `Weeks ${step * 2 + 1}–${step * 3}`, title: 'Hard Module 2 Endurance', desc: 'Timed quadratics, trig radians, and dense science passages.' },
        { tag: `Weeks ${step * 3 + 1}–${weeks}`, title: 'Full Mocks & Error Log', desc: `Take Bluebook Tests #4–6 at 8:00 AM aiming for ${target}+.` }
      ];
      document.getElementById('plan-phases-container').innerHTML = phases.map(p => `
        <div class="rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200/80 dark:border-slate-800 p-3.5">
          <span class="text-[11px] font-mono font-extrabold text-cobalt-600 dark:text-cobalt-400">${p.tag}</span>
          <div class="font-extrabold text-sm mt-0.5">${p.title}</div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">${p.desc}</p>
        </div>
      `).join('');
      currentPlanText = `SAT Warriors ${weeks}-Week Plan (${target}+)\n\n` + phases.map(p => `${p.tag} — ${p.title}: ${p.desc}`).join('\n');
    }
    document.getElementById('generate-plan-btn').addEventListener('click', () => {
      buildStudyPlan();
      showToast('Study roadmap updated!', 'success');
    });
    document.getElementById('copy-plan-btn').addEventListener('click', () => {
      copyTextFallback(currentPlanText, 'Study roadmap copied to clipboard!');
    });
    buildStudyPlan();

    const resources = {
      desmos: { file: 'SAT_Warriors_Desmos_Hacks.txt', text: 'SAT WARRIORS DESMOS CHEAT SHEET\n1. Linear fit: y1 ~ m*x1 + b\n2. Quadratic fit: y1 ~ a*x1^2 + b*x1 + c\n3. Stats: mean(L), median(L), stdev(L)' },
      vocab: { file: 'SAT_Warriors_Top_Vocab.txt', text: 'SAT WARRIORS TOP VOCAB\n1. Ameliorate - make better\n2. Bolster - strengthen\n3. Corroborate - confirm\n4. Ephemeral - short-lived\n5. Pragmatic - practical' },
      grammar: { file: 'SAT_Warriors_Grammar_Checklist.txt', text: 'SAT WARRIORS GRAMMAR RULES\n1. Period (.) = Semicolon (;)\n2. Colon requires a full sentence before it\n3. Non-essential clauses use 2 commas OR 2 dashes' }
    };
    function downloadResource(key) {
      const r = resources[key];
      const blob = new Blob([r.text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = r.file;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${r.file}!`, 'success');
    }
    window.downloadResource = downloadResource;

    // Initialize Firebase Auth & Cloud Sync on load
    initFirebaseEngine();
