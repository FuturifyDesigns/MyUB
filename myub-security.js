/**
 * MyUB Security Enhancement Module
 * Version: 1.3.0
 *
 * Load this script early on every page (after charset meta, before app logic).
 * Provides XSS helpers, auth abuse locks, HTTPS enforcement, and meta CSP fallback.
 */

// =============================================
// BOOT: HTTPS + meta security fallbacks (run first)
// =============================================
(function () {
    'use strict';

    try {
        var host = window.location.hostname || '';
        var isLocal = host === 'localhost' || host === '127.0.0.1' || host.indexOf('192.168.') === 0 || host.indexOf('10.') === 0;
        if (!isLocal && window.location.protocol === 'http:') {
            window.location.replace('https://' + window.location.host + window.location.pathname + window.location.search + window.location.hash);
            return;
        }
    } catch (_) {}

    function ensureMeta(attr, key, content) {
        try {
            var sel = attr === 'http-equiv'
                ? 'meta[http-equiv="' + key + '"]'
                : 'meta[name="' + key + '"]';
            var existing = document.head && document.head.querySelector(sel);
            if (existing) return;
            var m = document.createElement('meta');
            if (attr === 'http-equiv') m.setAttribute('http-equiv', key);
            else m.setAttribute('name', key);
            m.setAttribute('content', content);
            if (document.head) {
                var charset = document.head.querySelector('meta[charset]');
                if (charset && charset.nextSibling) document.head.insertBefore(m, charset.nextSibling);
                else document.head.insertBefore(m, document.head.firstChild);
            }
        } catch (_) {}
    }

    // Meta can enforce a subset of controls when edge HTTP headers are unavailable.
    ensureMeta('name', 'referrer', 'strict-origin-when-cross-origin');
    ensureMeta('http-equiv', 'Content-Security-Policy',
        "default-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests; " +
        "img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; " +
        "font-src 'self' https://fonts.gstatic.com data:; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://onesignal.com https://cdn.onesignal.com; " +
        "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://cdn.onesignal.com https://api.onesignal.com https://onesignal.com https://static.cloudflareinsights.com; " +
        "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cdn.onesignal.com https://api.onesignal.com https://onesignal.com https://*.onesignal.com https://push.myub.online https://uploads.myub.online https://files.myub.online https://0.peerjs.com wss://0.peerjs.com https://unpkg.com https://static.cloudflareinsights.com; " +
        "worker-src 'self' blob:; frame-src 'self' https://cdn.onesignal.com https://onesignal.com"
    );
})();

// =============================================
// CONSOLE PROTECTION
// =============================================
(function() {
    'use strict';
    
    // Disable verbose logging in production
    if (window.location.hostname !== 'localhost' && 
        window.location.hostname !== '127.0.0.1' &&
        window.location.hostname.indexOf('192.168.') !== 0) {
        
        const noop = function() {};
        
        // Store original for security warnings only
        const originalWarn = console.warn;
        const originalError = console.error;
        
        // Silence non-critical logs
        console.log = noop;
        console.debug = noop;
        console.info = noop;
        console.table = noop;
        console.trace = noop;
        console.dir = noop;
        console.dirxml = noop;
        console.group = noop;
        console.groupCollapsed = noop;
        console.groupEnd = noop;
        console.time = noop;
        console.timeEnd = noop;
        console.timeLog = noop;
        console.count = noop;
        console.countReset = noop;
        
        // Keep warnings and errors but filter stack traces
        console.warn = function(...args) {
            // Only show security-related warnings
            const msg = args.join(' ');
            if (msg.includes('Security:')) {
                originalWarn.apply(console, args);
            }
        };
        
        console.error = function(...args) {
            // Show errors but without full stack traces in production
            originalError.apply(console, ['MyUB Error:', args[0]]);
        };
        
        // Indicate production mode silently
        window.__MYUB_PROD__ = true;
    }
})();

(function() {
    'use strict';

    // =============================================
    // 1. XSS PROTECTION - Enhanced HTML Escaping
    // =============================================
    
    // Override or ensure escapeHtml is robust
    window.escapeHtml = function(str) {
        if (str === null || str === undefined) return '';
        if (typeof str !== 'string') str = String(str);
        
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;',
            '/': '&#x2F;',
            '`': '&#x60;',
            '=': '&#x3D;'
        };
        
        return str.replace(/[&<>"'`=\/]/g, function(char) {
            return map[char];
        });
    };

    // Sanitize URL to prevent javascript: protocol attacks
    window.sanitizeUrl = function(url) {
        if (!url) return '';
        url = String(url).trim();
        
        // Block dangerous protocols
        const dangerousProtocols = ['javascript:', 'data:', 'vbscript:', 'file:'];
        const lowerUrl = url.toLowerCase();
        
        for (const protocol of dangerousProtocols) {
            if (lowerUrl.startsWith(protocol)) {
                console.warn('Security: Blocked dangerous URL protocol:', protocol);
                return '';
            }
        }
        
        return url;
    };

    // Safe innerHTML alternative
    window.safeSetHTML = function(element, html) {
        if (!element) return;
        
        // Create a document fragment for safer insertion
        const template = document.createElement('template');
        template.innerHTML = html;
        
        // Remove dangerous elements
        const dangerous = template.content.querySelectorAll('script, iframe, object, embed, form[action*="javascript"]');
        dangerous.forEach(el => el.remove());
        
        // Remove dangerous attributes
        const allElements = template.content.querySelectorAll('*');
        allElements.forEach(el => {
            // Remove event handlers
            Array.from(el.attributes).forEach(attr => {
                if (attr.name.startsWith('on') || 
                    attr.name === 'href' && attr.value.toLowerCase().startsWith('javascript:') ||
                    attr.name === 'src' && attr.value.toLowerCase().startsWith('javascript:')) {
                    el.removeAttribute(attr.name);
                }
            });
        });
        
        element.innerHTML = '';
        element.appendChild(template.content);
    };

    // =============================================
    // 2. CSRF PROTECTION
    // =============================================
    
    // Generate CSRF token
    window.MyUBSecurity = window.MyUBSecurity || {};
    
    MyUBSecurity.generateCSRFToken = function() {
        const array = new Uint8Array(32);
        crypto.getRandomValues(array);
        return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
    };

    // Store CSRF token in session
    MyUBSecurity.csrfToken = sessionStorage.getItem('myub_csrf_token');
    if (!MyUBSecurity.csrfToken) {
        MyUBSecurity.csrfToken = MyUBSecurity.generateCSRFToken();
        sessionStorage.setItem('myub_csrf_token', MyUBSecurity.csrfToken);
    }

    // =============================================
    // 3. CLICKJACKING PROTECTION
    // =============================================
    
    // Frame-busting (for browsers that don't support CSP)
    if (window.self !== window.top) {
        console.warn('Security: Page loaded in frame, attempting to break out');
        try {
            window.top.location = window.self.location;
        } catch (e) {
            // If we can't break out, hide the page
            document.body.style.display = 'none';
            console.error('Security: Unable to break out of frame');
        }
    }

    // =============================================
    // 4. INPUT VALIDATION & SANITIZATION
    // =============================================
    
    MyUBSecurity.validateInput = {
        // Validate email format
        email: function(email) {
            const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
            return regex.test(email);
        },
        
        // Validate student ID (alphanumeric, reasonable length)
        studentId: function(id) {
            const regex = /^[a-zA-Z0-9]{5,20}$/;
            return regex.test(id);
        },
        
        // Validate name (letters, spaces, hyphens, apostrophes only)
        name: function(name) {
            const regex = /^[a-zA-Z\s\-']{2,50}$/;
            return regex.test(name);
        },
        
        // Validate UUID format
        uuid: function(uuid) {
            const regex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            return regex.test(uuid);
        },
        
        // Sanitize user input for display
        sanitizeText: function(text, maxLength = 10000) {
            if (!text) return '';
            text = String(text).substring(0, maxLength);
            return window.escapeHtml(text);
        }
    };

    // =============================================
    // 5. RATE LIMITING & AUTH ABUSE LOCKS (Client)
    // =============================================
    // NOTE: Client limits slow casual abuse only. Enable Supabase Auth rate limits
    // and Turnstile/CAPTCHA for real protection. See SECURITY.md / supabase-security.sql.

    MyUBSecurity.rateLimiter = {
        memory: {},

        check: function (action, limit, windowMs) {
            limit = limit == null ? 10 : limit;
            windowMs = windowMs == null ? 60000 : windowMs;
            var now = Date.now();
            var key = String(action || 'default');
            if (!this.memory[key]) this.memory[key] = [];
            this.memory[key] = this.memory[key].filter(function (t) { return now - t < windowMs; });
            if (this.memory[key].length >= limit) {
                return false;
            }
            this.memory[key].push(now);
            return true;
        }
    };

    /**
     * Persistent auth abuse guard (survives refresh; still bypassable by clearing storage).
     * Use before login / signup / password-reset attempts.
     */
    MyUBSecurity.authGuard = {
        STORAGE_KEY: 'myub_auth_abuse_v1',

        _read: function () {
            try {
                return JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '{}') || {};
            } catch (_) {
                return {};
            }
        },

        _write: function (data) {
            try {
                localStorage.setItem(this.STORAGE_KEY, JSON.stringify(data));
            } catch (_) {}
        },

        /**
         * @param {string} action e.g. 'login', 'signup', 'reset'
         * @param {{limit?:number, windowMs?:number, lockMs?:number}} opts
         * @returns {{ok:boolean, retryAfterSec?:number, message?:string}}
         */
        allow: function (action, opts) {
            opts = opts || {};
            var limit = opts.limit != null ? opts.limit : 5;
            var windowMs = opts.windowMs != null ? opts.windowMs : 15 * 60 * 1000;
            var lockMs = opts.lockMs != null ? opts.lockMs : 15 * 60 * 1000;
            var now = Date.now();
            var store = this._read();
            var entry = store[action] || { fails: [], lockedUntil: 0 };

            if (entry.lockedUntil && now < entry.lockedUntil) {
                var wait = Math.ceil((entry.lockedUntil - now) / 1000);
                return {
                    ok: false,
                    retryAfterSec: wait,
                    message: 'Too many attempts. Try again in ' + Math.ceil(wait / 60) + ' minute(s).'
                };
            }

            entry.fails = (entry.fails || []).filter(function (t) { return now - t < windowMs; });
            if (entry.fails.length >= limit) {
                entry.lockedUntil = now + lockMs;
                store[action] = entry;
                this._write(store);
                return {
                    ok: false,
                    retryAfterSec: Math.ceil(lockMs / 1000),
                    message: 'Too many attempts. Account protection locked this action temporarily.'
                };
            }

            // Also apply short in-memory burst limit
            if (!MyUBSecurity.rateLimiter.check('burst_' + action, 3, 10000)) {
                return {
                    ok: false,
                    retryAfterSec: 10,
                    message: 'Please wait a few seconds before trying again.'
                };
            }

            store[action] = entry;
            this._write(store);
            return { ok: true };
        },

        recordFailure: function (action) {
            var store = this._read();
            var entry = store[action] || { fails: [], lockedUntil: 0 };
            entry.fails = entry.fails || [];
            entry.fails.push(Date.now());
            store[action] = entry;
            this._write(store);
        },

        recordSuccess: function (action) {
            var store = this._read();
            if (store[action]) {
                store[action].fails = [];
                store[action].lockedUntil = 0;
                this._write(store);
            }
        }
    };

    /** Escape a string for safe inclusion inside a single-quoted JS/HTML attribute context */
    MyUBSecurity.escapeJsString = function (str) {
        return String(str == null ? '' : str)
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/"/g, '\\"')
            .replace(/\n/g, '\\n')
            .replace(/\r/g, '\\r')
            .replace(/</g, '\\u003c')
            .replace(/>/g, '\\u003e');
    };

    // =============================================
    // 6. SECURE LOCAL STORAGE WRAPPER
    // =============================================
    
    MyUBSecurity.storage = {
        // Never store sensitive data - this is for non-sensitive preferences only
        sensitiveKeys: ['password', 'token', 'secret', 'key', 'auth', 'credential'],
        
        isSensitive: function(key) {
            const lowerKey = key.toLowerCase();
            return this.sensitiveKeys.some(s => lowerKey.includes(s));
        },
        
        set: function(key, value) {
            if (this.isSensitive(key)) {
                console.warn('Security: Refusing to store sensitive data in localStorage:', key);
                return false;
            }
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch (e) {
                console.error('Storage error:', e);
                return false;
            }
        },
        
        get: function(key, defaultValue = null) {
            try {
                const item = localStorage.getItem(key);
                return item ? JSON.parse(item) : defaultValue;
            } catch (e) {
                return defaultValue;
            }
        },
        
        remove: function(key) {
            localStorage.removeItem(key);
        }
    };

    // =============================================
    // 7. ADMIN PAGE PROTECTION
    // =============================================
    // Client checks are bypassable. Real enforcement MUST be Supabase RLS + is_admin.

    MyUBSecurity.adminProtection = {
        /**
         * Prefer profiles.is_admin; fallback to optional expectedAdminId UUID.
         * @returns {Promise<{ok:boolean, user:object|null, profile:object|null, reason?:string}>}
         */
        checkAdminAccess: async function (supabaseClient, expectedAdminId) {
            try {
                if (!supabaseClient) {
                    return { ok: false, user: null, profile: null, reason: 'no_client' };
                }
                var userRes = await supabaseClient.auth.getUser();
                var user = userRes && userRes.data && userRes.data.user;
                if (!user) {
                    return { ok: false, user: null, profile: null, reason: 'unauthenticated' };
                }

                var sessionRes = await supabaseClient.auth.getSession();
                if (!sessionRes || !sessionRes.data || !sessionRes.data.session) {
                    return { ok: false, user: user, profile: null, reason: 'no_session' };
                }

                var profileRes = await supabaseClient
                    .from('profiles')
                    .select('id, is_admin, is_banned')
                    .eq('id', user.id)
                    .maybeSingle();
                var profile = profileRes && profileRes.data;

                if (profile && profile.is_banned === true) {
                    try { await supabaseClient.auth.signOut(); } catch (_) {}
                    return { ok: false, user: user, profile: profile, reason: 'banned' };
                }

                var isAdminFlag = !!(profile && (profile.is_admin === true || profile.is_admin === 'true' || profile.is_admin === 1));
                var matchesLegacyId = !!(expectedAdminId && user.id === expectedAdminId);

                if (!isAdminFlag && !matchesLegacyId) {
                    return { ok: false, user: user, profile: profile, reason: 'not_admin' };
                }

                return { ok: true, user: user, profile: profile };
            } catch (e) {
                return { ok: false, user: null, profile: null, reason: 'error' };
            }
        }
    };

    // =============================================
    // 8. SESSION SECURITY
    // =============================================
    
    MyUBSecurity.session = {
        // Session timeout (30 minutes of inactivity)
        timeoutMs: 30 * 60 * 1000,
        warningBeforeMs: 2 * 60 * 1000,
        checkIntervalMs: 30000,
        lastActivity: Date.now(),
        warningVisible: false,
        signingOut: false,
        checkTimer: null,
        authListenerBound: false,

        isPublicPage: function() {
            const path = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
            return path === '' || path === 'index.html' || path === 'verified.html' ||
                path === 'reset-password.html' || path === 'offline.html' || path === '404.html' ||
                path === 'privacy.html' || path === 'terms.html' || path === 'cookies.html' ||
                path === 'data-rights.html';
        },

        isIndexPage: function() {
            const path = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
            return path === '' || path === 'index.html';
        },

        getAuthClient: function() {
            if (window.supabaseClient) return window.supabaseClient;
            if (window.MyUBAuth && window.MyUBAuth.getClient) {
                try {
                    return window.MyUBAuth.getClient();
                } catch (e) {
                    return null;
                }
            }
            return null;
        },

        isAuthenticated: async function() {
            try {
                const client = this.getAuthClient();
                if (window.MyUBAuth && window.MyUBAuth.getSessionSafe && client) {
                    const { session } = await window.MyUBAuth.getSessionSafe(client);
                    return !!(session && session.user);
                }
                if (client) {
                    const { data: { session } } = await client.auth.getSession();
                    return !!(session && session.user);
                }
                if (window.MyUBAuth && window.MyUBAuth.hasStoredAuthToken) {
                    return window.MyUBAuth.hasStoredAuthToken();
                }
            } catch (e) {
                return false;
            }
            return false;
        },

        getInactiveMs: function() {
            const lastActivity = parseInt(sessionStorage.getItem('myub_last_activity'), 10);
            if (!lastActivity) return 0;
            return Date.now() - lastActivity;
        },

        updateActivity: function() {
            this.lastActivity = Date.now();
            sessionStorage.setItem('myub_last_activity', String(this.lastActivity));
            if (this.warningVisible) {
                this.hideWarningModal();
            }
        },

        clearActivity: function() {
            sessionStorage.removeItem('myub_last_activity');
            this.lastActivity = Date.now();
            if (this.warningVisible) {
                this.hideWarningModal();
            }
        },

        ensureModal: function() {
            if (document.getElementById('myub-session-modal')) return;

            const style = document.createElement('style');
            style.id = 'myub-session-modal-styles';
            style.textContent = [
                '#myub-session-modal{position:fixed;inset:0;background:rgba(15,23,42,.72);',
                'display:none;align-items:center;justify-content:center;z-index:100000;',
                'font-family:Outfit,system-ui,sans-serif;padding:20px}',
                '#myub-session-modal.show{display:flex}',
                '#myub-session-modal .myub-session-card{background:#fff;border-radius:20px;max-width:420px;',
                'width:100%;padding:32px 28px;box-shadow:0 24px 48px rgba(0,0,0,.22);text-align:center}',
                '#myub-session-modal h2{font-family:Sora,system-ui,sans-serif;font-size:22px;color:#1a365d;',
                'margin:0 0 10px}',
                '#myub-session-modal p{color:#64748b;font-size:15px;line-height:1.6;margin:0 0 24px}',
                '#myub-session-modal .myub-session-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}',
                '#myub-session-modal button{border:none;border-radius:12px;padding:12px 20px;font-size:15px;',
                'font-weight:600;cursor:pointer;min-width:140px}',
                '#myub-session-modal .myub-session-extend{background:#1a365d;color:#fff}',
                '#myub-session-modal .myub-session-signout{background:#f1f5f9;color:#334155}'
            ].join('');
            document.head.appendChild(style);

            const overlay = document.createElement('div');
            overlay.id = 'myub-session-modal';
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-labelledby', 'myub-session-modal-title');
            overlay.innerHTML =
                '<div class="myub-session-card">' +
                    '<h2 id="myub-session-modal-title">Are you still with us?</h2>' +
                    '<p>Your session has been idle for a while. Would you like to extend your session or sign out?</p>' +
                    '<div class="myub-session-actions">' +
                        '<button type="button" class="myub-session-extend">Extend session</button>' +
                        '<button type="button" class="myub-session-signout">Sign out</button>' +
                    '</div>' +
                '</div>';
            document.body.appendChild(overlay);

            const self = this;
            overlay.querySelector('.myub-session-extend').addEventListener('click', function() {
                self.extendSession();
            });
            overlay.querySelector('.myub-session-signout').addEventListener('click', function() {
                self.signOutUser();
            });
        },

        showWarningModal: function() {
            if (this.warningVisible || this.signingOut) return;
            this.ensureModal();
            const modal = document.getElementById('myub-session-modal');
            if (!modal) return;
            modal.classList.add('show');
            this.warningVisible = true;
        },

        hideWarningModal: function() {
            const modal = document.getElementById('myub-session-modal');
            if (modal) modal.classList.remove('show');
            this.warningVisible = false;
        },

        extendSession: function() {
            this.updateActivity();
            this.hideWarningModal();
        },

        signOutUser: function() {
            if (this.signingOut) return;
            this.signingOut = true;
            this.hideWarningModal();
            this.clearActivity();

            const redirectIfNeeded = () => {
                if (!this.isIndexPage()) {
                    window.location.href = 'index.html';
                }
            };

            const client = this.getAuthClient();
            if (client) {
                client.auth.signOut()
                    .then(redirectIfNeeded)
                    .catch(redirectIfNeeded)
                    .finally(() => { this.signingOut = false; });
            } else {
                redirectIfNeeded();
                this.signingOut = false;
            }
        },

        onUserActivity: function() {
            if (!this.isMonitoringEnabled) return;
            this.updateActivity();
        },

        bindAuthListener: function() {
            const client = this.getAuthClient();
            if (this.authListenerBound || !client) return;
            this.authListenerBound = true;
            const self = this;
            client.auth.onAuthStateChange(function(event) {
                if (event === 'SIGNED_IN') {
                    self.updateActivity();
                    self.startMonitoring();
                } else if (event === 'SIGNED_OUT') {
                    self.stopMonitoring();
                    self.clearActivity();
                }
            });
        },

        startMonitoring: function() {
            this.isMonitoringEnabled = true;
            if (!sessionStorage.getItem('myub_last_activity')) {
                this.updateActivity();
            }
            if (!this.checkTimer) {
                const self = this;
                this.checkTimer = setInterval(function() {
                    self.evaluateSession();
                }, this.checkIntervalMs);
            }
        },

        stopMonitoring: function() {
            this.isMonitoringEnabled = false;
            this.hideWarningModal();
            if (this.checkTimer) {
                clearInterval(this.checkTimer);
                this.checkTimer = null;
            }
        },

        evaluateSession: async function() {
            if (this.signingOut) return;

            const authed = await this.isAuthenticated();
            if (!authed) {
                this.stopMonitoring();
                if (this.isPublicPage()) {
                    this.clearActivity();
                }
                return;
            }

            this.startMonitoring();
            const inactiveMs = this.getInactiveMs();

            if (inactiveMs >= this.timeoutMs) {
                console.warn('Security: Session timeout, logging out');
                this.signOutUser();
                return;
            }

            if (inactiveMs >= (this.timeoutMs - this.warningBeforeMs)) {
                this.showWarningModal();
            }
        },

        init: function() {
            const self = this;
            this.isMonitoringEnabled = false;

            ['click', 'keypress', 'scroll', 'touchstart'].forEach(function(event) {
                document.addEventListener(event, function() {
                    self.onUserActivity();
                }, { passive: true });
            });

            const boot = async function() {
                self.bindAuthListener();
                const authed = await self.isAuthenticated();
                if (authed) {
                    self.startMonitoring();
                    await self.evaluateSession();
                } else if (self.isPublicPage()) {
                    self.clearActivity();
                }
            };

            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', boot);
            } else {
                boot();
            }

            let clientWaitAttempts = 0;
            const clientWait = setInterval(function() {
                if (self.getAuthClient()) {
                    clearInterval(clientWait);
                    self.bindAuthListener();
                    self.evaluateSession();
                } else if (++clientWaitAttempts > 40) {
                    clearInterval(clientWait);
                }
            }, 250);
        }
    };

    // =============================================
    // 9. CONTENT SECURITY
    // =============================================
    
    // Block inline script execution attempts via innerHTML
    const originalInnerHTML = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (originalInnerHTML && originalInnerHTML.set) {
        Object.defineProperty(Element.prototype, 'innerHTML', {
            set: function(value) {
                // Log potential XSS attempts
                if (typeof value === 'string' && 
                    (value.includes('<script') || 
                     value.includes('javascript:') ||
                     value.includes('onerror=') ||
                     value.includes('onload='))) {
                    console.warn('Security: Potentially dangerous HTML detected');
                }
                return originalInnerHTML.set.call(this, value);
            },
            get: originalInnerHTML.get
        });
    }

    // =============================================
    // 10. SECURE FETCH WRAPPER
    // =============================================
    
    MyUBSecurity.secureFetch = async function(url, options = {}) {
        // Validate URL
        if (!url || typeof url !== 'string') {
            throw new Error('Invalid URL');
        }
        
        // Block requests to unexpected domains
        const allowedDomains = [
            'weuxtwmaqmbhskjpjdyi.supabase.co',
            'cdn.jsdelivr.net',
            'fonts.googleapis.com',
            'fonts.gstatic.com',
            'cdn.onesignal.com',
            'cdnjs.cloudflare.com',
            'unpkg.com'
        ];
        
        try {
            const urlObj = new URL(url, window.location.origin);
            const isAllowed = allowedDomains.some(domain => urlObj.hostname.endsWith(domain)) ||
                              urlObj.hostname === window.location.hostname;
            
            if (!isAllowed && !url.startsWith('/')) {
                console.warn('Security: Blocked request to unauthorized domain:', urlObj.hostname);
                throw new Error('Unauthorized domain');
            }
        } catch (e) {
            if (e.message === 'Unauthorized domain') throw e;
            // Relative URLs are okay
        }
        
        // Add CSRF token for POST/PUT/DELETE
        if (options.method && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(options.method.toUpperCase())) {
            options.headers = options.headers || {};
            options.headers['X-CSRF-Token'] = MyUBSecurity.csrfToken;
        }
        
        return fetch(url, options);
    };

    // =============================================
    // 11. SQL INJECTION PREVENTION (for dynamic queries)
    // =============================================
    
    MyUBSecurity.sanitizeForQuery = function(value) {
        if (typeof value !== 'string') return value;
        
        // Remove or escape potentially dangerous SQL characters
        // Note: Primary SQL injection prevention should be server-side/RLS
        return value
            .replace(/'/g, "''")
            .replace(/;/g, '')
            .replace(/--/g, '')
            .replace(/\/\*/g, '')
            .replace(/\*\//g, '');
    };

    // =============================================
    // 12. CONSOLE PROTECTION (Production)
    // =============================================
    
    MyUBSecurity.protectConsole = function() {
        // Warn users about console usage (like Facebook does)
        console.log('%cStop!', 'color: red; font-size: 50px; font-weight: bold;');
        console.log('%cThis is a browser feature intended for developers.', 'font-size: 16px;');
        console.log('%cIf someone told you to paste something here, it\'s likely a scam.', 'font-size: 16px; color: red;');
    };

    // =============================================
    // 13. INITIALIZATION
    // =============================================
    
    // Initialize session security
    MyUBSecurity.session.init();

    // Load BDPA consent / cookie banner (once)
    (function loadConsentScript() {
        if (document.querySelector('script[data-myub-consent]')) return;
        var s = document.createElement('script');
        s.src = 'myub-consent.js?v=7';
        s.defer = true;
        s.setAttribute('data-myub-consent', '1');
        (document.head || document.documentElement).appendChild(s);
    })();
    
    // Protect console in production
    if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        MyUBSecurity.protectConsole();
    }
    
    // Log security module loaded
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        console.log('MyUB Security Module v1.2.0 loaded');
    }

    // =============================================
    // 14. EXPORT FOR GLOBAL ACCESS
    // =============================================
    
    window.MyUBSecurity = MyUBSecurity;

})();

/**
 * SERVER-SIDE REQUIREMENTS (cannot be enforced by this file alone):
 * See SECURITY.md and supabase-security.sql in the repo root.
 */
