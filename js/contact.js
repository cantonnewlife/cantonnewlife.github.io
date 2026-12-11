/**
 * Contact Form Controller with Multi-Layer Anti-AI & Anti-Spam Protection
 * - Enforces Name, Message, and AT LEAST ONE of Email or Phone
 * - Layer 1: Dual off-screen decoy honeypot traps
 * - Layer 2: Distorted HTML5 <canvas> visual verification code (zero plaintext in DOM)
 * - Layer 3: Tactile "Slide to Verify" gesture (pointer/touch path & velocity + keyboard support)
 * - Layer 4: Silent background SHA-256 Proof-of-Work micro-puzzle (Web Crypto API)
 * - Layer 5: Trusted human interaction checks, minimum dwell time (4s), & cooldown rate limit
 * - Layer 6: Optional server-verified Cloudflare Turnstile + Web3Forms / Formspree delivery
 */

(function () {
  const COOLDOWN_KEY = 'nlpc_contact_last_submit';
  const MIN_DWELL_MS = 4000;
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes ambiguous 0/O, 1/I/L
  const CODE_LENGTH = 5;
  const POW_ZERO_BITS = 14; // First 3 hex chars = '000' & 4th hex char in 0..3 (~16k SHA-256 hashes avg)

  let loadedAt = Date.now();
  let expectedCode = '';
  let formConfig = null;
  let pastorEmail = '';
  let pastorDisplayName = 'our Pastor';
  let turnstileWidgetId = null;

  // Behavioral & verification state (kept strictly in closure, never on DOM/window)
  let trustedInputEvents = 0;
  let sliderVerified = false;
  let sliderProgress = 0;
  let powState = {
    seed: '',
    nonce: null,
    hash: '',
    solved: false,
    running: false,
    supported: Boolean(window.crypto && window.crypto.subtle),
  };

  const els = {};

  function cacheDom() {
    els.form = document.getElementById('contact-form');
    els.status = document.getElementById('form-status');
    els.name = document.getElementById('contact-name');
    els.email = document.getElementById('contact-email');
    els.phone = document.getElementById('contact-phone');
    els.message = document.getElementById('contact-message');
    els.honeypot = document.getElementById('company-website');
    els.honeypotCheck = document.getElementById('confirm-email-copy');
    els.reachBackGroup = document.getElementById('reach-back-group');

    els.powBadge = document.getElementById('pow-badge');
    els.captchaCanvas = document.getElementById('captcha-canvas');
    els.captchaInput = document.getElementById('captcha-input');
    els.audioChallenge = document.getElementById('audio-challenge-btn');
    els.refreshChallenge = document.getElementById('refresh-challenge-btn');

    els.sliderTrack = document.getElementById('slider-verify');
    els.sliderFill = document.getElementById('slider-fill');
    els.sliderLabel = document.getElementById('slider-label');
    els.sliderThumb = document.getElementById('slider-thumb');
    els.sliderIcon = document.getElementById('slider-icon');

    els.turnstileContainer = document.getElementById('turnstile-container');
    els.submitBtn = document.getElementById('submit-btn');

    els.errName = document.getElementById('error-name');
    els.errEmail = document.getElementById('error-email');
    els.errPhone = document.getElementById('error-phone');
    els.errReachBack = document.getElementById('error-reach-back');
    els.errMessage = document.getElementById('error-message');
    els.errCaptcha = document.getElementById('error-captcha');
    els.errSlider = document.getElementById('error-slider');
    els.errVerify = document.getElementById('error-verify');
  }

  function randomInt(max) {
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  // =========================================================================
  // Layer 2: Distorted HTML5 <canvas> Verification Code (Zero DOM Plaintext)
  // =========================================================================

  function generateVisualCode() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    }
    expectedCode = code;
    drawVisualCode(code);
    if (els.captchaInput) {
      els.captchaInput.value = '';
      setFieldError(els.captchaInput, els.errCaptcha, '');
    }
  }

  function speakVisualCode() {
    if (!('speechSynthesis' in window) || !expectedCode) return;
    window.speechSynthesis.cancel();
    const spoken = expectedCode
      .split('')
      .map((ch) => (/\d/.test(ch) ? `number ${ch}` : `letter ${ch}`))
      .join('. ');
    const utterance = new SpeechSynthesisUtterance(`Verification code: ${spoken}.`);
    utterance.lang = 'en-US';
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
  }

  function drawVisualCode(code) {
    const canvas = els.captchaCanvas;
    if (!canvas || !canvas.getContext) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 196;
    const height = 54;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Subtle warm textured background
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#f7f3ea');
    bg.addColorStop(1, '#ece5d6');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle interference curves (breaks simple OCR while keeping characters crisp for humans)
    const curveColors = ['rgba(26, 49, 42, 0.16)', 'rgba(125, 44, 54, 0.14)', 'rgba(179, 136, 63, 0.22)'];
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.strokeStyle = curveColors[i % curveColors.length];
      ctx.lineWidth = 1.2 + (randomInt(10) / 10);
      ctx.moveTo(0, randomInt(height));
      ctx.bezierCurveTo(
        width * 0.3, randomInt(height),
        width * 0.7, randomInt(height),
        width, randomInt(height)
      );
      ctx.stroke();
    }

    // Scattered micro-dots
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(26, 49, 42, 0.15)' : 'rgba(125, 44, 54, 0.12)';
      ctx.beginPath();
      ctx.arc(randomInt(width), randomInt(height), 1 + (randomInt(10) / 10), 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw each character with slight random rotation, offset, and church-palette ink
    const inkPalette = ['#11221d', '#1d3b32', '#66232b', '#263631'];
    const fonts = [
      '700 28px Georgia, serif',
      '700 26px "Plus Jakarta Sans", sans-serif',
      '700 27px "Trebuchet MS", sans-serif',
    ];

    const slotWidth = (width - 24) / code.length;
    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      const cx = 18 + slotWidth * i + slotWidth * 0.42 + (randomInt(7) - 3);
      const cy = height * 0.56 + (randomInt(9) - 4);
      const angle = ((randomInt(34) - 17) * Math.PI) / 180;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.font = fonts[randomInt(fonts.length)];
      ctx.fillStyle = inkPalette[randomInt(inkPalette.length)];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }

    // One gentle foreground cross-line
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(26, 49, 42, 0.2)';
    ctx.lineWidth = 1.1;
    ctx.moveTo(8, 14 + randomInt(26));
    ctx.quadraticCurveTo(width / 2, randomInt(height), width - 8, 14 + randomInt(26));
    ctx.stroke();
  }

  // =========================================================================
  // Layer 3: Tactile "Slide to Verify" Gesture (Pointer/Touch + Keyboard)
  // =========================================================================

  function setSliderVisual(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    sliderProgress = clamped;

    const maxTravel = Math.max(0, els.sliderTrack.clientWidth - els.sliderThumb.offsetWidth - 6);
    const px = (clamped / 100) * maxTravel;
    els.sliderThumb.style.transform = `translateX(${px}px)`;
    els.sliderFill.style.width = `${px + els.sliderThumb.offsetWidth / 2}px`;
    els.sliderThumb.setAttribute('aria-valuenow', String(Math.round(clamped)));
  }

  function markSliderVerified() {
    sliderVerified = true;
    setSliderVisual(100);
    els.sliderTrack.classList.remove('invalid');
    els.sliderTrack.classList.add('verified');
    els.sliderLabel.textContent = 'Verified human interaction';
    els.sliderIcon.innerHTML = '<polyline points="20 6 9 17 4 12"></polyline>';
    setFieldError(null, els.errSlider, '');
  }

  function resetSlider() {
    sliderVerified = false;
    els.sliderTrack.classList.remove('verified', 'invalid');
    els.sliderLabel.textContent = 'Slide handle all the way right →';
    els.sliderIcon.innerHTML = '<polyline points="9 18 15 12 9 6"></polyline>';
    setSliderVisual(0);
    setFieldError(null, els.errSlider, '');
  }

  function initSlideToVerify() {
    let dragging = false;
    let startClientX = 0;
    let dragStartTime = 0;
    let moveCount = 0;
    let kbSteps = 0;

    els.sliderThumb.addEventListener('pointerdown', (e) => {
      if (sliderVerified || !e.isTrusted) return;
      dragging = true;
      startClientX = e.clientX;
      dragStartTime = performance.now();
      moveCount = 0;
      els.sliderThumb.setPointerCapture(e.pointerId);
    });

    els.sliderThumb.addEventListener('pointermove', (e) => {
      if (!dragging || sliderVerified || !e.isTrusted) return;
      const maxTravel = Math.max(1, els.sliderTrack.clientWidth - els.sliderThumb.offsetWidth - 6);
      const delta = e.clientX - startClientX;
      const pct = (delta / maxTravel) * 100;
      moveCount++;
      setSliderVisual(pct);

      if (pct >= 94) {
        const elapsed = performance.now() - dragStartTime;
        dragging = false;
        // Require realistic human drag trajectory (multiple move frames & >= 100ms)
        if (moveCount >= 4 && elapsed >= 100) {
          markSliderVerified();
        } else {
          resetSlider();
          setFieldError(null, els.errSlider, 'Please slide smoothly across the bar to verify.');
        }
      }
    });

    const handlePointerRelease = () => {
      if (!dragging) return;
      dragging = false;
      if (!sliderVerified) {
        setSliderVisual(0);
      }
    };

    els.sliderThumb.addEventListener('pointerup', handlePointerRelease);
    els.sliderThumb.addEventListener('pointercancel', handlePointerRelease);

    // Full keyboard accessibility: press Right Arrow repeatedly to slide smoothly
    els.sliderThumb.addEventListener('keydown', (e) => {
      if (sliderVerified || !e.isTrusted) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        kbSteps++;
        const next = Math.min(100, sliderProgress + 20);
        setSliderVisual(next);
        if (next >= 100 && kbSteps >= 4) {
          markSliderVerified();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSliderVisual(Math.max(0, sliderProgress - 20));
      }
    });

    window.addEventListener('resize', () => {
      if (sliderVerified) setSliderVisual(100);
    });
  }

  // =========================================================================
  // Layer 4: Silent Background SHA-256 Proof-of-Work (Web Crypto API)
  // =========================================================================

  function bytesToHex(buffer) {
    const bytes = new Uint8Array(buffer);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function updatePowBadge(ready, text) {
    if (!els.powBadge) return;
    els.powBadge.textContent = text;
    els.powBadge.classList.toggle('ready', Boolean(ready));
  }

  function startProofOfWork() {
    if (powState.running || powState.solved) return;

    if (!powState.supported) {
      powState.solved = true;
      updatePowBadge(true, 'Verification ready');
      return;
    }

    const seedBytes = new Uint8Array(12);
    window.crypto.getRandomValues(seedBytes);
    powState.seed = `${Date.now()}-${bytesToHex(seedBytes)}`;
    powState.nonce = null;
    powState.hash = '';
    powState.running = true;
    updatePowBadge(false, 'Running security check…');

    const encoder = new TextEncoder();
    let counter = 0;

    async function runChunk() {
      const batchSize = 500;
      for (let i = 0; i < batchSize; i++) {
        const digest = await window.crypto.subtle.digest('SHA-256', encoder.encode(`${powState.seed}:${counter}`));
        const hex = bytesToHex(digest);
        // Check POW_ZERO_BITS (14 leading zero bits -> '000' + nibble 0..3)
        if (hex.startsWith('000') && parseInt(hex[3], 16) < (16 >> (POW_ZERO_BITS - 12))) {
          powState.nonce = counter;
          powState.hash = hex;
          powState.solved = true;
          powState.running = false;
          updatePowBadge(true, 'Security check ready');
          return;
        }
        counter++;
      }
      setTimeout(runChunk, 4);
    }

    runChunk().catch(() => {
      powState.solved = true;
      powState.running = false;
      updatePowBadge(true, 'Verification ready');
    });
  }

  function resetProofOfWork() {
    powState.solved = false;
    powState.running = false;
    powState.nonce = null;
    powState.hash = '';
    startProofOfWork();
  }

  // =========================================================================
  // Validation & Submission Helpers
  // =========================================================================

  function setFieldError(inputEl, errorEl, message) {
    if (!errorEl) return;
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      if (inputEl) {
        inputEl.classList.add('invalid');
        inputEl.setAttribute('aria-invalid', 'true');
      }
    } else {
      errorEl.textContent = '';
      errorEl.hidden = true;
      if (inputEl) {
        inputEl.classList.remove('invalid');
        inputEl.removeAttribute('aria-invalid');
      }
    }
  }

  function showStatus(type, htmlContent) {
    els.status.className = `form-alert ${type}`;
    els.status.innerHTML = htmlContent;
    els.status.hidden = false;
    els.status.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function clearAllErrors() {
    setFieldError(els.name, els.errName, '');
    setFieldError(els.email, els.errEmail, '');
    setFieldError(els.phone, els.errPhone, '');
    els.email?.removeAttribute('aria-invalid');
    els.phone?.removeAttribute('aria-invalid');
    setFieldError(null, els.errReachBack, '');
    els.reachBackGroup.classList.remove('has-error');
    setFieldError(els.message, els.errMessage, '');
    setFieldError(els.captchaInput, els.errCaptcha, '');
    setFieldError(null, els.errSlider, '');
    els.sliderTrack.classList.remove('invalid');
    setFieldError(null, els.errVerify, '');
    els.status.hidden = true;
  }

  function isValidEmail(val) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val);
  }

  function isValidPhone(val) {
    const digits = val.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }

  function getCooldownRemaining(cooldownSec) {
    const last = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    if (!last) return 0;
    const elapsedSec = Math.floor((Date.now() - last) / 1000);
    return Math.max(0, cooldownSec - elapsedSec);
  }

  function loadTurnstileIfConfigured(siteKey) {
    if (!siteKey) return;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile && els.turnstileContainer) {
        turnstileWidgetId = window.turnstile.render(els.turnstileContainer, {
          sitekey: siteKey,
          theme: 'light',
        });
      }
    };
    document.head.appendChild(script);
  }

  function validateForm() {
    clearAllErrors();
    let valid = true;
    let firstInvalidEl = null;

    const noteInvalid = (el) => {
      valid = false;
      if (!firstInvalidEl && el) firstInvalidEl = el;
    };

    const name = els.name.value.trim();
    const email = els.email.value.trim();
    const phone = els.phone.value.trim();
    const message = els.message.value.trim();
    const typedCode = els.captchaInput.value.trim().toUpperCase();

    if (name.length < 2) {
      setFieldError(els.name, els.errName, 'Please enter your name.');
      noteInvalid(els.name);
    }

    if (!email && !phone) {
      els.reachBackGroup.classList.add('has-error');
      els.email.setAttribute('aria-invalid', 'true');
      els.phone.setAttribute('aria-invalid', 'true');
      setFieldError(
        null,
        els.errReachBack,
        `Please provide at least an email address or a phone number so ${pastorDisplayName} can reach back to you.`
      );
      noteInvalid(els.email);
    } else {
      if (email && !isValidEmail(email)) {
        setFieldError(els.email, els.errEmail, 'Please enter a valid email address.');
        noteInvalid(els.email);
      }
      if (phone && !isValidPhone(phone)) {
        setFieldError(els.phone, els.errPhone, 'Please enter a valid phone number (at least 7 digits).');
        noteInvalid(els.phone);
      }
    }

    if (message.length < 10) {
      setFieldError(els.message, els.errMessage, 'Please write a short message (at least 10 characters).');
      noteInvalid(els.message);
    }

    if (!typedCode || typedCode !== expectedCode) {
      setFieldError(els.captchaInput, els.errCaptcha, 'Code does not match. Please check the image or click refresh for a new code.');
      generateVisualCode();
      noteInvalid(els.captchaInput);
    }

    if (!sliderVerified) {
      els.sliderTrack.classList.add('invalid');
      setFieldError(null, els.errSlider, 'Please slide the handle all the way right to confirm you are human.');
      noteInvalid(els.sliderThumb);
    }

    if (powState.supported && !powState.solved) {
      setFieldError(null, els.errVerify, 'Security check is finishing — please wait a second and try again.');
      noteInvalid(els.submitBtn);
    }

    if (!valid && firstInvalidEl) {
      firstInvalidEl.focus();
    }

    return { valid, name, email, phone, message };
  }

  async function submitToProvider(payload, turnstileToken) {
    const provider = formConfig?.provider || 'prototype';

    if (provider === 'web3forms' && formConfig.web3formsAccessKey) {
      const body = {
        access_key: formConfig.web3formsAccessKey,
        subject: `New Church Website Message from ${payload.name}`,
        from_name: 'Canton New Life Website',
        name: payload.name,
        phone: payload.phone || '(not provided)',
        message: payload.message,
        botcheck: false,
      };
      if (payload.email) {
        body.email = payload.email;
        body.replyto = payload.email;
      } else {
        body.contact_email = '(not provided — please reply by phone)';
      }
      if (turnstileToken) body['cf-turnstile-response'] = turnstileToken;

      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Could not send message via Web3Forms.');
      }
      return { mode: 'live' };
    }

    if (provider === 'formspree' && formConfig.endpoint) {
      const body = {
        name: payload.name,
        email: payload.email || undefined,
        phone: payload.phone || undefined,
        message: payload.message,
        _subject: `New Church Website Message from ${payload.name}`,
      };
      if (turnstileToken) body['cf-turnstile-response'] = turnstileToken;

      const res = await fetch(formConfig.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error('Could not deliver your message via Formspree.');
      }
      return { mode: 'live' };
    }

    return { mode: 'prototype' };
  }

  async function handleSubmit(e) {
    e.preventDefault();

    // Layer 1: Dual Honeypot traps (silently drop automated bot submissions)
    if (els.honeypot.value.trim() !== '' || els.honeypotCheck?.checked) {
      showStatus('success', '<strong>Thank you.</strong> Your message has been received.');
      els.form.reset();
      return;
    }

    // Layer 5a: Minimum dwell time check (4s)
    if (Date.now() - loadedAt < MIN_DWELL_MS) {
      showStatus('error', 'Please take a moment to review your message before submitting.');
      return;
    }

    // Layer 5b: Trusted interaction check (typing the 5-char code alone naturally produces >= 5 trusted events)
    if (trustedInputEvents < CODE_LENGTH) {
      showStatus('error', 'Automated form submission was blocked. Please type your verification code manually.');
      return;
    }

    // Layer 5c: Cooldown rate-limit check
    const cooldownSec = formConfig?.cooldownSeconds || 45;
    const remaining = getCooldownRemaining(cooldownSec);
    if (remaining > 0) {
      showStatus(
        'error',
        `To prevent spam, please wait <strong>${remaining} seconds</strong> before sending another message.`
      );
      return;
    }

    const check = validateForm();
    if (!check.valid) return;

    // Layer 6: Optional Cloudflare Turnstile verification
    let turnstileToken = '';
    if (formConfig?.turnstileSiteKey && window.turnstile && turnstileWidgetId !== null) {
      turnstileToken = window.turnstile.getResponse(turnstileWidgetId);
      if (!turnstileToken) {
        setFieldError(null, els.errVerify, 'Please complete the security verification box.');
        return;
      }
    }

    els.submitBtn.disabled = true;
    els.submitBtn.textContent = 'Sending…';

    try {
      const result = await submitToProvider(
        {
          name: check.name,
          email: check.email,
          phone: check.phone,
          message: check.message,
        },
        turnstileToken
      );

      localStorage.setItem(COOLDOWN_KEY, String(Date.now()));

      if (result.mode === 'live') {
        showStatus(
          'success',
          `<strong>Message sent!</strong> Thank you, ${window.ChurchSite.escapeHtml(check.name)}. ${window.ChurchSite.escapeHtml(pastorDisplayName)} will get back to you soon.`
        );
      } else {
        const replyVia = [check.email, check.phone].filter(Boolean).join(' · ');
        showStatus(
          'info',
          `<strong>Prototype Mode — All Anti-AI &amp; Validation Checks Passed!</strong><br>` +
            `When connected to Web3Forms or Formspree in <code>/admin</code> (or <code>data/site-config.json</code>), this message will be emailed directly to <strong>${window.ChurchSite.escapeHtml(pastorEmail)}</strong>.<br>` +
            `<small style="display:block; margin-top:8px;"><strong>From:</strong> ${window.ChurchSite.escapeHtml(check.name)} (${window.ChurchSite.escapeHtml(replyVia)})</small>`
        );
      }

      els.form.reset();
      generateVisualCode();
      resetSlider();
      resetProofOfWork();
      trustedInputEvents = 0;
      loadedAt = Date.now();
    } catch (err) {
      showStatus(
        'error',
        `<strong>Unable to send right now:</strong> ${window.ChurchSite.escapeHtml(err.message)} You can also reach ${window.ChurchSite.escapeHtml(pastorDisplayName)} directly using the details on the right.`
      );
    } finally {
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = `Send Message to ${pastorDisplayName}`;
    }
  }

  async function init() {
    cacheDom();
    generateVisualCode();
    initSlideToVerify();
    startProofOfWork();

    els.refreshChallenge.addEventListener('click', generateVisualCode);
    if (els.audioChallenge) {
      if ('speechSynthesis' in window) {
        els.audioChallenge.addEventListener('click', speakVisualCode);
      } else {
        els.audioChallenge.hidden = true;
      }
    }
    els.form.addEventListener('submit', handleSubmit);

    // Count genuine human typing/input events (rejects scripts setting .value programmatically)
    [els.name, els.email, els.phone, els.message, els.captchaInput].forEach((input) => {
      input?.addEventListener('input', (e) => {
        if (e.isTrusted) trustedInputEvents++;
      });
    });

    // Clear paired error as soon as user types into either email or phone
    [els.email, els.phone].forEach((input) => {
      input.addEventListener('input', () => {
        if (els.email.value.trim() || els.phone.value.trim()) {
          els.reachBackGroup.classList.remove('has-error');
          els.email.removeAttribute('aria-invalid');
          els.phone.removeAttribute('aria-invalid');
          setFieldError(null, els.errReachBack, '');
        }
      });
    });

    els.captchaInput.addEventListener('input', () => {
      setFieldError(els.captchaInput, els.errCaptcha, '');
    });

    try {
      const cfg = await window.ChurchSite.getConfig();
      formConfig = cfg.contactForm;
      pastorEmail = cfg.pastor?.email || '';
      pastorDisplayName = cfg.pastor?.displayName || 'our Pastor';
      if (els.submitBtn) {
        els.submitBtn.textContent = `Send Message to ${pastorDisplayName}`;
      }
      if (formConfig?.turnstileSiteKey) {
        loadTurnstileIfConfigured(formConfig.turnstileSiteKey);
      }
    } catch (err) {
      console.warn('Contact config load warning:', err);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
