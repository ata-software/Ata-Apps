/**
 * ===================================================================
 * α1Q GÜVENLİK SİSTEMİ - JAVASCRIPT
 * ===================================================================
 */

(function () {
    "use strict";

    const STORAGE_LOCK_KEY = "ata_a1q_lock_v1";
    // Only the host application may start a new lock. Reopening restores the saved state.

    let countdownInterval = null;
    let countdownFadeTimeout = null;
    let ringAnimationRunning = false;
    const stateListeners = new Set();
    function notifyState(state) {
        for (const callback of stateListeners) {
            try { callback(state); } catch (error) { console.error("α1Q state listener:", error); }
        }
    }
    let isLockActive = false;
    let isCountingDown = false;
    // Static UI mode. A read-only JSONBin Access Key is preferable to a Master Key.
    // Browser code and the fetched JSON record are visible to visitors.
    const JSONBIN_ID = "6b21bceb26847e55ce5c2bad";
    const JSONBIN_ACCESS_KEY = "$2a$10$LVrEtbfwHTz3roAQcYtBquP3PtJ1gSHm04RasmJkeLFIa8D0FTvzq";
    const UNLOCK_API = `https://api.jsonbin.io/v3/b/${JSONBIN_ID}/latest`;
    let unlockRequest = null;
    let preferredBinHeader = "X-Access-Key";
    let lastPinTapAt = null;

    // Web Audio API
    let audioCtx = null;

    function getAudioContext() {
        if (!audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) {
                audioCtx = new AudioContextClass();
            }
        }
        if (audioCtx && audioCtx.state === "suspended") {
            audioCtx.resume();
        }
        return audioCtx;
    }

    /**
     * Synthesize Apple iOS Countdown Tick Sound
     */
    function playCountdownTick() {
        try {
            const ctx = getAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.type = "sine";
            osc.frequency.setValueAtTime(1050, now);
            osc.frequency.exponentialRampToValueAtTime(750, now + 0.035);

            gain.gain.setValueAtTime(0.01, now);
            gain.gain.linearRampToValueAtTime(0.18, now + 0.006);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(now);
            osc.stop(now + 0.055);
        } catch (e) { }
    }

    /**
     * Synthesize Deep Bass Warning Accord for Lockdown
     */
    function playLockdownSound() {
        try {
            const ctx = getAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;

            const chords = [130.81, 155.56, 196.0]; // C3 minor chord
            chords.forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();

                osc.type = "sawtooth";
                osc.frequency.setValueAtTime(freq, now + idx * 0.08);

                gain.gain.setValueAtTime(0, now + idx * 0.08);
                gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.08 + 0.03);
                gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.65);

                osc.connect(gain);
                gain.connect(ctx.destination);

                osc.start(now + idx * 0.08);
                osc.stop(now + idx * 0.08 + 0.7);
            });
        } catch (e) { }
    }

    /**
     * Synthesize Apple Pay / FaceID Style Uplifting Unlock Chime
     */
    function playUnlockChime() {
        try {
            const ctx = getAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;

            const freqs = [1046.5, 1567.98]; // C6 -> G6
            freqs.forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();

                osc.type = "sine";
                osc.frequency.setValueAtTime(freq, now + idx * 0.1);

                gain.gain.setValueAtTime(0, now + idx * 0.1);
                gain.gain.linearRampToValueAtTime(0.24, now + idx * 0.1 + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.5);

                osc.connect(gain);
                gain.connect(ctx.destination);

                osc.start(now + idx * 0.1);
                osc.stop(now + idx * 0.1 + 0.52);
            });
        } catch (e) { }
    }

    // DOM Elements
    const countdownOverlay = document.getElementById("countdownOverlay");
    const countdownNumber = document.getElementById("countdownNumber");
    const countdownProgressBar = document.getElementById("countdownProgressBar");
    const securityLockOverlay = document.getElementById("securityLockOverlay");
    const pinUnlockTrigger = document.getElementById("pinUnlockTrigger");
    const pinOverlay = document.getElementById("pinOverlay");
    const pinForm = document.getElementById("pinForm");
    const pinInput = document.getElementById("pinInput");
    const pinError = document.getElementById("pinError");
    const pinClose = document.getElementById("pinClose");
    const pinSubmit = document.getElementById("pinSubmit");
    const lockContainer = document.querySelector(".security-lock-container");

    // The crop holds a compact local copy of the same avatar. If the full-size
    // asset is unavailable, hide the broken image instead of covering the backup.
    for (const image of document.querySelectorAll?.(".security-avatar-img") || []) {
        const useBackup=()=>{image.hidden=true;};
        image.addEventListener("error",useBackup);
        image.addEventListener("load",()=>{image.hidden=!(image.naturalWidth>0);});
        if(image.complete && !image.naturalWidth)useBackup();
    }

    function saveLockState(locked) {
        try {
            localStorage.setItem(STORAGE_LOCK_KEY, locked ? "locked" : "unlocked");
        } catch (e) { /* Storage can be disabled in private/restricted contexts. */ }
    }
    function readLockState() {
        try { return localStorage.getItem(STORAGE_LOCK_KEY); }
        catch (e) { return null; }
    }
    function clearCountdownFade() {
        if (countdownFadeTimeout !== null) {
            clearTimeout(countdownFadeTimeout);
            countdownFadeTimeout = null;
        }
        const box = document.querySelector(".countdown-box");
        if (box) box.classList.remove("fading-out");
    }
    function syncRingAnimation() {
        const shouldRun = isLockActive && !document.hidden;
        if (shouldRun === ringAnimationRunning) return;
        ringAnimationRunning = shouldRun;
        // The filter's SMIL animation is opt-in, not a hidden perpetual loop.
        const ripple = document.getElementById("a1qRingRippleAnimation");
        try {
            if (shouldRun) ripple?.beginElement?.();
            else ripple?.endElement?.();
        } catch (e) { }
    }

    // =========================================================================
    // 1. 3-SECOND SECURITY COUNTDOWN
    // =========================================================================
    function startCountdown() {
        if (isLockActive) return;
        if (isCountingDown && countdownInterval) return;

        // Store immediately, even if the user closes the page during the countdown.
        saveLockState(true);
        clearCountdownFade();
        isCountingDown = true;
        document.documentElement.classList.add("a1q-overlay-active");

        if (countdownInterval) {
            clearInterval(countdownInterval);
            countdownInterval = null;
        }

        const TOTAL_COUNTDOWN_SECONDS = 3;
        let secondsLeft = TOTAL_COUNTDOWN_SECONDS;
        if (countdownNumber) {
            countdownNumber.textContent = secondsLeft;
            countdownNumber.classList.remove("tick-pop");
        }
        if (countdownProgressBar) {
            countdownProgressBar.style.transition = "none";
            countdownProgressBar.style.width = "100%";
            void countdownProgressBar.offsetWidth; // Force layout
            countdownProgressBar.style.transition = "width 3s linear";
            countdownProgressBar.style.width = "0%";
        }

        if (countdownOverlay) {
            countdownOverlay.classList.add("active");
            countdownOverlay.setAttribute("aria-hidden", "false");
        }

        notifyState("countdown");
        playCountdownTick();

        countdownInterval = setInterval(() => {
            secondsLeft--;

            if (countdownNumber) {
                countdownNumber.textContent = secondsLeft;
                countdownNumber.classList.add("tick-pop");
                setTimeout(() => {
                    if (countdownNumber) countdownNumber.classList.remove("tick-pop");
                }, 180);
            }

            playCountdownTick();

            if (secondsLeft <= 0) {
                clearInterval(countdownInterval);
                countdownInterval = null;
                isCountingDown = false;

                transitionCountdownToLockScreen();
            }
        }, 1000);
    }

    /**
     * Seamless, ultra-smooth cross-fade transition from countdown to lock screen.
     */
    function transitionCountdownToLockScreen() {
        isLockActive = true;
        isCountingDown = false;

        closePinPanel(false);



        // 1. Mark transition active so transition curves run smoothly without boot jump
        document.documentElement.classList.add("security-animating");

        // 2. Activate lock screen behind the fading countdown overlay
        if (securityLockOverlay) {
            securityLockOverlay.classList.add("active");
            securityLockOverlay.setAttribute("aria-hidden", "false");
        }


        syncRingAnimation();
        notifyState("locked");

        // 3. Trigger soft fade-out for countdown elements
        const countdownBox = document.querySelector(".countdown-box");
        if (countdownOverlay) countdownOverlay.classList.add("fading-out");
        if (countdownBox) countdownBox.classList.add("fading-out");


        // Play deep bass lockdown sound softly as lock screen appears
        playLockdownSound();

        // 5. Finalize once 100% invisible (850ms)
        countdownFadeTimeout = setTimeout(() => {
            countdownFadeTimeout = null;

            if (countdownOverlay) {
                countdownOverlay.classList.remove("active", "fading-out");
                countdownOverlay.setAttribute("aria-hidden", "true");
            }
            if (countdownBox) countdownBox.classList.remove("fading-out");

            // Unlocking before the fade finishes must not restore the old lock.
            if (!isLockActive) {
                document.documentElement.classList.remove("security-animating");
                return;
            }

            document.documentElement.classList.remove("security-animating");
            document.documentElement.classList.add("security-locked-boot");
        }, 850);
    }

    // =========================================================================
    // 2. α1Q v19.5 (Fullscreen Security Lockout)
    // =========================================================================
    function enterLockMode(playSound = true) {
        document.documentElement.classList.add("a1q-overlay-active");
        isLockActive = true;
        isCountingDown = false;

        closePinPanel(false);

        saveLockState(true);
        clearCountdownFade();
        document.documentElement.classList.remove("security-animating");
        document.documentElement.classList.add("security-locked-boot");

        if (countdownInterval) {
            clearInterval(countdownInterval);
            countdownInterval = null;
        }

        if (countdownOverlay) {
            countdownOverlay.classList.remove("active", "fading-out");
            countdownOverlay.setAttribute("aria-hidden", "true");
        }



        if (securityLockOverlay) {
            securityLockOverlay.classList.add("active");
            securityLockOverlay.setAttribute("aria-hidden", "false");
        }


        syncRingAnimation();
        notifyState("locked");
        if (playSound) {
            playLockdownSound();
        }
    }

    /**
     * Exit security lock mode after correct PIN
     */
    function exitLockMode() {
        if (!isLockActive) return;
        isLockActive = false;
        isCountingDown = false;
        closePinPanel(false);

        // Explicitly persist the unlocked state as well.
        saveLockState(false);
        clearCountdownFade();
        syncRingAnimation();
        document.documentElement.classList.remove("security-locked-boot", "security-animating", "a1q-overlay-active");
        if (countdownOverlay) {
            countdownOverlay.classList.remove("active", "fading-out");
            countdownOverlay.setAttribute("aria-hidden", "true");
        }

        if (countdownInterval) {
            clearInterval(countdownInterval);
            countdownInterval = null;
        }


        if (securityLockOverlay) {
            securityLockOverlay.classList.remove("active");
            securityLockOverlay.setAttribute("aria-hidden", "true");
        }



        notifyState("unlocked");
        playUnlockChime();
    }

    // =========================================================================
    // 3. PIN PANEL
    // =========================================================================
    function updatePinViewport() {
        if (!pinOverlay || pinOverlay.hidden) return;
        const viewport = window.visualViewport;
        const h = viewport ? viewport.height : window.innerHeight;
        const top = viewport ? viewport.offsetTop : 0;
        if (h > 0) pinOverlay.style.setProperty("--pin-viewport-height", h + "px");
        pinOverlay.style.setProperty("--pin-viewport-top", (top || 0) + "px");
    }

    function clearPinError() {
        if (pinError) pinError.textContent = "";
        if (pinInput) pinInput.removeAttribute("aria-invalid");
    }

    function setPinBusy(busy) {
        if (pinSubmit) {
            pinSubmit.disabled = busy;
            pinSubmit.textContent = busy ? "Kontrol ediliyor…" : "Kilidi Aç";
        }
        if (pinInput) pinInput.readOnly = busy;
    }

    function closePinPanel(restoreFocus = true) {
        lastPinTapAt = null;
        if (unlockRequest) {
            unlockRequest.abort();
            unlockRequest = null;
        }
        setPinBusy(false);
        if (!pinOverlay) return;
        const wasOpen = !pinOverlay.hidden;
        if (pinInput) {
            pinInput.value = "";
            if (wasOpen) pinInput.blur();
        }
        clearPinError();
        pinOverlay.hidden = true;
        if (lockContainer) lockContainer.inert = false;
        if (pinUnlockTrigger) {
            pinUnlockTrigger.setAttribute("aria-expanded", "false");
            if (restoreFocus && wasOpen && isLockActive) pinUnlockTrigger.focus({preventScroll:true});
        }
    }

    function openPinPanel() {
        if (!isLockActive || !pinOverlay || !pinInput || !pinOverlay.hidden) return;
        pinInput.value = "";
        clearPinError();
        pinOverlay.hidden = false;
        if (lockContainer) lockContainer.inert = true;
        if (pinUnlockTrigger) pinUnlockTrigger.setAttribute("aria-expanded","true");
        updatePinViewport();
        // Keep focus synchronous with the tap so mobile Safari may show its keyboard.
        pinInput.focus({preventScroll:true});
    }

    // Count two consecutive taps; do not depend on mobile browser dblclick behavior.
    if (pinUnlockTrigger) pinUnlockTrigger.addEventListener("click", () => {
        if (!isLockActive || !pinOverlay || !pinOverlay.hidden) {
            lastPinTapAt = null;
            return;
        }
        const now = Date.now();
        if (lastPinTapAt !== null && now - lastPinTapAt <= 550 && now >= lastPinTapAt) {
            lastPinTapAt = null;
            openPinPanel();
        } else {
            lastPinTapAt = now;
        }
    });
    if (pinClose) pinClose.addEventListener("click", () => closePinPanel());
    if (pinOverlay) pinOverlay.addEventListener("click", e => {
        if (e.target === pinOverlay) closePinPanel();
    });
    if (pinInput) pinInput.addEventListener("input", clearPinError);

    // Always ask the live provider; never accept an offline/cached password
    // and never unlock on a transport failure. A smaller CORS header set and
    // a bounded alternate-header attempt handle Safari/PWA transport errors.
    function binTransportError(kind) {
        const error=new Error(kind);
        error.kind=kind;
        return error;
    }

    async function readPasswordBin(signal) {
        let lastResponse=null,lastError=null;
        const alternate=preferredBinHeader==="X-Access-Key"?"X-Master-Key":"X-Access-Key";
        for (const header of [preferredBinHeader,alternate]) {
            if(signal.aborted)throw binTransportError("cancelled");
            const attempt=new AbortController();
            const cancel=()=>attempt.abort();
            signal.addEventListener("abort",cancel,{once:true});
            let timedOut=false;
            const timer=setTimeout(()=>{timedOut=true;attempt.abort();},8500);
            try {
                const response=await fetch(UNLOCK_API,{
                    method:"GET",
                    headers:{[header]:JSONBIN_ACCESS_KEY,Accept:"application/json"},
                    mode:"cors",
                    credentials:"omit",
                    cache:"no-store",
                    redirect:"error",
                    signal:attempt.signal
                });
                if(signal.aborted)throw binTransportError("cancelled");
                lastResponse={ok:response.ok,status:response.status,data:null,badData:false};
                if(response.ok){
                    try{lastResponse.data=await response.json();}
                    catch(error){
                        if(attempt.signal.aborted)throw error;
                        lastResponse.badData=true;
                    }
                    if(signal.aborted)throw binTransportError("cancelled");
                    preferredBinHeader=header;
                    return lastResponse;
                }
                // Never retry an accepted response, wrong PIN, rate limit, or
                // ordinary server/record error. Only authentication or transport.
                if(response.status!==401 && response.status!==403)return lastResponse;
            }catch(error){
                if(signal.aborted)throw binTransportError("cancelled");
                lastError=binTransportError(timedOut?"timeout":"network");
                // If response parsing timed out, it is not a successful response.
                if(lastResponse?.ok)lastResponse=null;
            }finally{
                clearTimeout(timer);
                signal.removeEventListener("abort",cancel);
            }
        }
        if(lastResponse)return lastResponse;
        throw lastError||binTransportError("network");
    }

    if (pinForm) pinForm.addEventListener("submit", async e => {
        e.preventDefault();
        if (!isLockActive || !pinOverlay || pinOverlay.hidden || !pinInput || unlockRequest) return;
        const password = pinInput.value;
        if (!password || password.length > 128) {
            if (pinError) pinError.textContent = "Şifreyi girin.";
            pinInput.setAttribute("aria-invalid","true");
            return;
        }

        clearPinError();
        const controller = new AbortController();
        unlockRequest = controller;
        setPinBusy(true);
        const timeout = setTimeout(() => controller.abort(), 19000);
        try {
            const result = await readPasswordBin(controller.signal);
            if (unlockRequest !== controller || pinOverlay.hidden || !isLockActive) return;
            if (result.ok) {
                if(result.badData){
                    if(pinError)pinError.textContent="Doğrulama servisi geçersiz veri döndürdü.";
                    return;
                }
                const data=result.data;
                if (unlockRequest !== controller || pinOverlay.hidden || !isLockActive) return;
                const record = data?.record ?? data;
                const stored = record?.security?.password;
                if (typeof stored !== "string" || !stored || stored.length > 128) {
                    if (pinError) pinError.textContent = "Bin şifre ayarı bulunamadı.";
                    return;
                }
                if (password === stored) {
                    exitLockMode();
                    return;
                }
                if (pinError) pinError.textContent = "Şifre hatalı. Tekrar deneyin.";
                pinInput.setAttribute("aria-invalid","true");
                pinInput.value = "";
            } else if (result.status === 401 || result.status === 403) {
                if (pinError) pinError.textContent = `JSONBin erişimi reddedildi (HTTP ${result.status}). Bin ID ve anahtar iznini kontrol edin.`;
            } else if (result.status === 404) {
                if (pinError) pinError.textContent = "JSONBin bulunamadı. Bin ID’yi kontrol edin.";
            } else if (result.status === 429) {
                if (pinError) pinError.textContent = "Çok fazla deneme. Biraz bekleyin.";
            } else {
                if (pinError) pinError.textContent = "Doğrulama servisine ulaşılamadı.";
            }
        } catch (error) {
            if (unlockRequest === controller && !pinOverlay.hidden) {
                if(pinError){
                    if(typeof navigator!=="undefined" && navigator.onLine===false)
                        pinError.textContent="İnternet bağlantısı yok. Bağlandıktan sonra tekrar deneyin.";
                    else if(error.kind==="timeout" || controller.signal.aborted)
                        pinError.textContent="JSONBin doğrulaması zaman aşımına uğradı. Tekrar deneyin.";
                    else
                        pinError.textContent="JSONBin bağlantısı kurulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.";
                }
            }
        } finally {
            clearTimeout(timeout);
            if (unlockRequest === controller) {
                unlockRequest = null;
                setPinBusy(false);
                if (!pinOverlay.hidden && isLockActive) pinInput.focus({preventScroll:true});
            }
        }
    });

    window.addEventListener("keydown", e => {
        if (!pinOverlay || pinOverlay.hidden) return;
        if (e.key === "Escape") {
            e.preventDefault();
            closePinPanel();
        }
    });
    if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", updatePinViewport);
        window.visualViewport.addEventListener("scroll", updatePinViewport);
    }
    window.addEventListener("resize", updatePinViewport);

    // Integration entry point: call this when the host's own failed-login
    // logic reaches its lock threshold. This UI does not verify host logins.
    window.A1Q = Object.assign(window.A1Q || {}, {
        startLock: startCountdown,
        isLocked: () => isLockActive,
        isCountingDown: () => isCountingDown,
        onStateChange(callback) {
            if (typeof callback !== "function") return () => {};
            stateListeners.add(callback);
            return () => stateListeners.delete(callback);
        }
    });

    function syncPageVisibility() {
        if (document.hidden) {
            document.documentElement.classList.add("a1q-page-hidden");
        } else {
            document.documentElement.classList.remove("a1q-page-hidden");
            // Resuming an interrupted countdown must show the lock, not restart it.
            if (isCountingDown && readLockState() === "locked") enterLockMode(false);
        }
        syncRingAnimation();
    }
    document.addEventListener("visibilitychange", syncPageVisibility);
    window.addEventListener("pageshow", event => {
        if (event.persisted) syncPageVisibility();
    });

    function init() {
        if (readLockState() === "locked") enterLockMode(false);
        else if (readLockState() === null) saveLockState(false);
        syncPageVisibility();
    }

    init();

})();
