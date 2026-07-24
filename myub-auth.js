/**
 * MyUB Auth helpers
 * - Remember Me stores EMAIL ONLY (never passwords)
 * - Session persistence uses localStorage vs sessionStorage
 *
 * SECURITY: Passwords must never be written to localStorage/sessionStorage.
 * Old base64 password keys are wiped on load.
 */
(function (global) {
    'use strict';

    var REMEMBER_FLAG_KEY = 'myub_remember_me';
    var REMEMBER_EMAIL_KEY = 'myub_remembered_email';
    /** @deprecated Legacy key — wiped on every load; never write here again */
    var LEGACY_PASSWORD_KEY = 'myub_remembered_password_b64';

    function wipeLegacyPasswordStorage() {
        try {
            global.localStorage.removeItem(LEGACY_PASSWORD_KEY);
            global.sessionStorage.removeItem(LEGACY_PASSWORD_KEY);
        } catch (_) {}
    }

    wipeLegacyPasswordStorage();

    function shouldPersistLogin() {
        try {
            return global.localStorage.getItem(REMEMBER_FLAG_KEY) === 'true';
        } catch (_) {
            return false;
        }
    }

    function preferencesAllowed() {
        if (!global.MyUBConsent) return true;
        if (typeof global.MyUBConsent.hasDecision === 'function' && !global.MyUBConsent.hasDecision()) {
            return true;
        }
        return !!(global.MyUBConsent.allowPreferences && global.MyUBConsent.allowPreferences());
    }

    function ensurePreferencesForRememberMe() {
        if (!global.MyUBConsent || typeof global.MyUBConsent.saveChoice !== 'function') return;
        if (preferencesAllowed() && global.MyUBConsent.hasDecision && global.MyUBConsent.hasDecision()) return;
        var prefs = global.MyUBConsent.getPrefs ? global.MyUBConsent.getPrefs() : {};
        global.MyUBConsent.saveChoice({
            preferences: true,
            functional: !!(prefs && prefs.functional)
        });
    }

    function getAuthStorage() {
        return shouldPersistLogin() ? global.localStorage : global.sessionStorage;
    }

    function createClient(url, key) {
        if (!global.supabase || typeof global.supabase.createClient !== 'function') {
            return null;
        }
        var client = global.supabase.createClient(url, key, {
            auth: {
                persistSession: true,
                storage: getAuthStorage(),
                autoRefreshToken: true,
                detectSessionInUrl: true
            }
        });
        global.supabaseClient = client;
        return client;
    }

    /**
     * Remember email only. The password argument is ignored (kept for call-site compatibility).
     */
    function saveRememberedCredentials(email) {
        try {
            wipeLegacyPasswordStorage();
            if (!email) return;
            if (!preferencesAllowed()) {
                ensurePreferencesForRememberMe();
            }
            global.localStorage.setItem(REMEMBER_EMAIL_KEY, String(email).trim().toLowerCase());
            global.localStorage.setItem(REMEMBER_FLAG_KEY, 'true');
        } catch (_) {}
    }

    function clearRememberedCredentials() {
        try {
            global.localStorage.removeItem(REMEMBER_EMAIL_KEY);
            wipeLegacyPasswordStorage();
            global.localStorage.setItem(REMEMBER_FLAG_KEY, 'false');
        } catch (_) {}
    }

    function syncRememberCheckbox() {
        var rememberCheckbox = global.document.getElementById('rememberMe');
        if (!rememberCheckbox) return;
        rememberCheckbox.checked = shouldPersistLogin();
        rememberCheckbox.setAttribute('aria-checked', rememberCheckbox.checked ? 'true' : 'false');
    }

    function loadRememberedCredentials() {
        wipeLegacyPasswordStorage();
        var loginEmail = global.document.getElementById('loginEmail');
        var loginPassword = global.document.getElementById('loginPassword');
        var rememberCheckbox = global.document.getElementById('rememberMe');
        if (!loginEmail || !rememberCheckbox) return;

        // Never auto-fill passwords from storage
        if (loginPassword && loginPassword.value && global.localStorage.getItem(LEGACY_PASSWORD_KEY)) {
            loginPassword.value = '';
        }

        var rememberMe = shouldPersistLogin() && preferencesAllowed();
        rememberCheckbox.checked = rememberMe;
        rememberCheckbox.setAttribute('aria-checked', rememberMe ? 'true' : 'false');

        if (!rememberMe) {
            if (shouldPersistLogin() && !preferencesAllowed()) {
                clearRememberedCredentials();
            }
            return;
        }

        var email = global.localStorage.getItem(REMEMBER_EMAIL_KEY);
        if (email) {
            loginEmail.value = email;
        }
    }

    function handleRememberMeChange() {
        var rememberCheckbox = global.document.getElementById('rememberMe');
        var loginEmail = global.document.getElementById('loginEmail');
        if (!rememberCheckbox) return;

        wipeLegacyPasswordStorage();
        rememberCheckbox.setAttribute('aria-checked', rememberCheckbox.checked ? 'true' : 'false');

        if (rememberCheckbox.checked) {
            ensurePreferencesForRememberMe();
            var email = loginEmail ? loginEmail.value.trim().toLowerCase() : '';
            if (email) {
                saveRememberedCredentials(email);
            } else {
                try {
                    global.localStorage.setItem(REMEMBER_FLAG_KEY, 'true');
                } catch (_) {}
            }
        } else {
            clearRememberedCredentials();
        }
    }

    try {
        global.addEventListener('myub-consent-changed', function (e) {
            var detail = e && e.detail;
            if (detail && detail.preferences === false) {
                clearRememberedCredentials();
                syncRememberCheckbox();
                var loginPassword = global.document.getElementById('loginPassword');
                if (loginPassword) loginPassword.value = '';
            }
        });
    } catch (_) {}

    global.MyUBAuth = {
        shouldPersistLogin: shouldPersistLogin,
        getAuthStorage: getAuthStorage,
        createClient: createClient,
        saveRememberedCredentials: saveRememberedCredentials,
        clearRememberedCredentials: clearRememberedCredentials,
        loadRememberedCredentials: loadRememberedCredentials,
        handleRememberMeChange: handleRememberMeChange,
        syncRememberCheckbox: syncRememberCheckbox,
        wipeLegacyPasswordStorage: wipeLegacyPasswordStorage
    };
})(typeof window !== 'undefined' ? window : this);
