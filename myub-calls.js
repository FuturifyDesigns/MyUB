// =============================================
// MyUB Voice & Video Call Handler
// Include on authenticated pages for 1:1 calls
// =============================================

(function () {
    'use strict';

    var peer = null;
    var peerReady = false;
    var peerReadyWaiters = [];
    var currentUser = null;
    var supabaseClient = null;
    var currentCall = null;
    var pendingRemoteCall = null;
    var localStream = null;
    var isVideoCall = false;
    var isMuted = false;
    var isVideoOff = false;
    var callTimer = null;
    var callSeconds = 0;
    var incomingCallData = null;
    var callRingtone = null;
    var isInitialized = false;
    var activePeerName = '';

    var ICE_CONFIG = {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            {
                urls: 'turn:openrelay.metered.ca:80',
                username: 'openrelayproject',
                credential: 'openrelayproject'
            },
            {
                urls: 'turn:openrelay.metered.ca:443',
                username: 'openrelayproject',
                credential: 'openrelayproject'
            },
            {
                urls: 'turn:openrelay.metered.ca:443?transport=tcp',
                username: 'openrelayproject',
                credential: 'openrelayproject'
            }
        ],
        sdpSemantics: 'unified-plan'
    };

    function mediaConstraints(withVideo) {
        return {
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
            },
            video: withVideo ? {
                width: { ideal: 1280, min: 640 },
                height: { ideal: 720, min: 480 },
                frameRate: { ideal: 30, min: 15 },
                facingMode: 'user',
                aspectRatio: { ideal: 16 / 9 }
            } : false
        };
    }

    function peerIdFor(userId) {
        return 'myub_' + String(userId).replace(/-/g, '_');
    }

    var callStyles = [
        '.myub-incoming-call-toast{position:fixed;top:16px;right:16px;z-index:99999;display:none;align-items:center;gap:14px;max-width:380px;width:calc(100% - 32px);padding:16px 18px;border-radius:20px;background:linear-gradient(145deg,#0f2744 0%,#1a4b8c 100%);border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 50px rgba(15,39,68,.45);animation:myubCallSlide .28s ease}',
        '.myub-incoming-call-toast.show{display:flex}',
        '@keyframes myubCallSlide{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}',
        '@keyframes myubCallPulse{0%,100%{box-shadow:0 0 0 0 rgba(196,30,58,.45)}50%{box-shadow:0 0 0 12px rgba(196,30,58,0)}}',
        '@keyframes myubCallRing{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}',
        '.myub-call-avatar{width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#1a4b8c,#2c6cb0);display:flex;align-items:center;justify-content:center;font:700 18px/1 Outfit,Source Sans 3,sans-serif;color:#fff;overflow:hidden;flex-shrink:0;animation:myubCallPulse 1.6s ease-in-out infinite}',
        '.myub-call-avatar img{width:100%;height:100%;object-fit:cover}',
        '.myub-call-info{flex:1;min-width:0}',
        '.myub-call-name{font:700 15px/1.3 Outfit,Source Sans 3,sans-serif;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.myub-call-type{margin-top:4px;display:flex;align-items:center;gap:6px;font:500 12px/1.3 Source Sans 3,sans-serif;color:rgba(255,255,255,.72)}',
        '.myub-call-type svg{width:14px;height:14px}',
        '.myub-call-actions{display:flex;gap:10px}',
        '.myub-call-btn{width:46px;height:46px;border:0;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:transform .15s,filter .15s}',
        '.myub-call-btn:hover{transform:scale(1.06)}',
        '.myub-call-btn svg{width:20px;height:20px;color:#fff}',
        '.myub-call-btn.accept{background:#1f9d55}',
        '.myub-call-btn.decline{background:#c41e3a}',
        '.myub-call-modal{position:fixed;inset:0;z-index:100000;display:none;background:#07111f}',
        '.myub-call-modal.show{display:block}',
        '.myub-call-stage{position:absolute;inset:0;display:flex;flex-direction:column;background:radial-gradient(120% 80% at 50% 0%,#1a4b8c 0%,#0b1a2e 48%,#07111f 100%)}',
        '.myub-call-stage.is-video{background:#050a12}',
        '.myub-call-top{position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:max(18px,env(safe-area-inset-top)) 20px 12px;color:#fff}',
        '.myub-call-badge{display:inline-flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1);font:600 12px/1 Source Sans 3,sans-serif;letter-spacing:.02em;text-transform:uppercase}',
        '.myub-call-badge-dot{width:8px;height:8px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 4px rgba(34,197,94,.18)}',
        '.myub-call-badge-dot.ringing{background:#c41e3a;box-shadow:0 0 0 4px rgba(196,30,58,.2);animation:myubCallPulse 1.2s ease-in-out infinite}',
        '.myub-call-timer{font:600 14px/1 Outfit,sans-serif;color:rgba(255,255,255,.85)}',
        '.myub-call-center{flex:1;position:relative;display:flex;align-items:center;justify-content:center;padding:12px 20px 140px;min-height:0}',
        '.myub-voice-panel{display:flex;flex-direction:column;align-items:center;text-align:center;gap:18px;max-width:420px;width:100%}',
        '.myub-voice-panel.hide{display:none}',
        '.myub-modal-avatar{width:148px;height:148px;border-radius:50%;background:linear-gradient(145deg,#1a4b8c,#2f6fad);display:flex;align-items:center;justify-content:center;font:700 48px/1 Outfit,sans-serif;color:#fff;overflow:hidden;border:3px solid rgba(255,255,255,.18);box-shadow:0 20px 60px rgba(0,0,0,.35)}',
        '.myub-modal-avatar.ringing{animation:myubCallRing 1.4s ease-in-out infinite}',
        '.myub-modal-avatar img{width:100%;height:100%;object-fit:cover}',
        '.myub-modal-name{font:700 28px/1.15 Outfit,Libre Baskerville,serif;color:#fff}',
        '.myub-modal-status{font:500 15px/1.4 Source Sans 3,sans-serif;color:rgba(255,255,255,.7)}',
        '.myub-modal-status.connected{color:#86efac}',
        '.myub-video-container{display:none;position:absolute;inset:0}',
        '.myub-video-container.show{display:block}',
        '.myub-remote-video-wrap{position:absolute;inset:0;background:#000}',
        '.myub-remote-video{width:100%;height:100%;object-fit:cover;background:#000}',
        '.myub-video-placeholder{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:linear-gradient(180deg,#102a43,#07111f);color:rgba(255,255,255,.55);font:500 14px Source Sans 3,sans-serif}',
        '.myub-video-placeholder svg{width:56px;height:56px}',
        '.myub-local-video-wrap{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(118px,calc(env(safe-area-inset-bottom) + 110px));width:min(34vw,168px);aspect-ratio:9/16;border-radius:16px;overflow:hidden;border:2px solid rgba(255,255,255,.35);box-shadow:0 12px 40px rgba(0,0,0,.45);background:#111;z-index:4}',
        '.myub-local-video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1);background:#1a1a1a}',
        '.myub-video-overlay{position:absolute;left:20px;top:max(64px,calc(env(safe-area-inset-top) + 52px));z-index:3;color:#fff;text-shadow:0 2px 12px rgba(0,0,0,.45)}',
        '.myub-video-overlay .myub-modal-name{font-size:22px}',
        '.myub-video-overlay .myub-modal-status{font-size:13px;color:rgba(255,255,255,.82)}',
        '.myub-call-controls{position:absolute;left:0;right:0;bottom:0;z-index:5;display:flex;justify-content:center;padding:0 16px max(28px,calc(env(safe-area-inset-bottom) + 18px));pointer-events:none}',
        '.myub-control-bar{pointer-events:auto;display:flex;align-items:flex-end;gap:18px;padding:14px 18px;border-radius:28px;background:rgba(8,16,28,.72);border:1px solid rgba(255,255,255,.1);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 16px 40px rgba(0,0,0,.35)}',
        '.myub-ctrl{display:flex;flex-direction:column;align-items:center;gap:8px;min-width:64px;background:transparent;border:0;color:rgba(255,255,255,.78);cursor:pointer}',
        '.myub-ctrl span{font:600 11px/1 Source Sans 3,sans-serif;letter-spacing:.02em}',
        '.myub-ctrl-btn{width:56px;height:56px;border-radius:50%;border:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.12);color:#fff;transition:transform .15s,background .15s}',
        '.myub-ctrl:hover .myub-ctrl-btn{transform:translateY(-2px);background:rgba(255,255,255,.18)}',
        '.myub-ctrl.active .myub-ctrl-btn{background:#c41e3a}',
        '.myub-ctrl.end .myub-ctrl-btn{background:#c41e3a;width:64px;height:64px}',
        '.myub-ctrl.accept .myub-ctrl-btn{background:#1f9d55;width:64px;height:64px}',
        '.myub-ctrl svg{width:24px;height:24px}',
        '.myub-ctrl.end svg,.myub-ctrl.accept svg{width:28px;height:28px}',
        '.myub-ctrl.hidden{display:none}',
        '@media (max-width:480px){.myub-incoming-call-toast{left:12px;right:12px;width:auto;max-width:none}.myub-modal-avatar{width:120px;height:120px;font-size:40px}.myub-modal-name{font-size:24px}.myub-control-bar{gap:12px;padding:12px 14px}.myub-ctrl{min-width:56px}.myub-ctrl-btn{width:50px;height:50px}.myub-ctrl.end .myub-ctrl-btn,.myub-ctrl.accept .myub-ctrl-btn{width:58px;height:58px}.myub-local-video-wrap{width:112px;bottom:max(108px,calc(env(safe-area-inset-bottom) + 98px))}}'
    ].join('');

    var callToastHTML = '' +
        '<div class="myub-incoming-call-toast" id="myubIncomingCallToast">' +
            '<div class="myub-call-avatar" id="myubToastAvatar"><span id="myubToastAvatarText">--</span></div>' +
            '<div class="myub-call-info">' +
                '<div class="myub-call-name" id="myubToastName">Incoming call</div>' +
                '<div class="myub-call-type" id="myubToastType"><span>Incoming voice call</span></div>' +
            '</div>' +
            '<div class="myub-call-actions">' +
                '<button type="button" class="myub-call-btn decline" onclick="MyUBCalls.declineCall()" aria-label="Decline">' +
                    '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12"/></svg>' +
                '</button>' +
                '<button type="button" class="myub-call-btn accept" onclick="MyUBCalls.acceptCall()" aria-label="Accept">' +
                    '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>' +
                '</button>' +
            '</div>' +
        '</div>';

    var callModalHTML = '' +
        '<div class="myub-call-modal" id="myubCallModal" aria-modal="true" role="dialog">' +
            '<div class="myub-call-stage" id="myubCallStage">' +
                '<div class="myub-call-top">' +
                    '<div class="myub-call-badge"><span class="myub-call-badge-dot" id="myubCallBadgeDot"></span><span id="myubCallBadgeText">MyUB Call</span></div>' +
                    '<div class="myub-call-timer" id="myubModalTimer">00:00</div>' +
                '</div>' +
                '<div class="myub-call-center">' +
                    '<div class="myub-video-container" id="myubVideoContainer">' +
                        '<div class="myub-remote-video-wrap">' +
                            '<video class="myub-remote-video" id="myubRemoteVideo" autoplay playsinline></video>' +
                            '<div class="myub-video-placeholder" id="myubVideoPlaceholder">' +
                                '<svg fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24"><path d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>' +
                                '<span>Connecting camera…</span>' +
                            '</div>' +
                            '<div class="myub-video-overlay">' +
                                '<div class="myub-modal-name" id="myubVideoName">User</div>' +
                                '<div class="myub-modal-status" id="myubVideoStatus">Calling…</div>' +
                            '</div>' +
                            '<div class="myub-local-video-wrap">' +
                                '<video class="myub-local-video" id="myubLocalVideo" autoplay playsinline muted></video>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="myub-voice-panel" id="myubVoicePanel">' +
                        '<div class="myub-modal-avatar" id="myubModalAvatar"><span id="myubModalAvatarText">--</span></div>' +
                        '<div class="myub-modal-name" id="myubModalName">User</div>' +
                        '<div class="myub-modal-status" id="myubModalStatus">Calling…</div>' +
                    '</div>' +
                '</div>' +
                '<div class="myub-call-controls">' +
                    '<div class="myub-control-bar" id="myubOutgoingActions">' +
                        '<button type="button" class="myub-ctrl" id="myubMuteBtn" onclick="MyUBCalls.toggleMute()"><div class="myub-ctrl-btn"><svg id="myubMuteIcon" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"/></svg><svg id="myubMuteIconOff" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" style="display:none"><path d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/><path d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"/></svg></div><span>Mute</span></button>' +
                        '<button type="button" class="myub-ctrl hidden" id="myubVideoToggleBtn" onclick="MyUBCalls.toggleVideo()"><div class="myub-ctrl-btn"><svg id="myubVideoIcon" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg><svg id="myubVideoIconOff" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" style="display:none"><path d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/><path d="M3 3l18 18"/></svg></div><span>Camera</span></button>' +
                        '<button type="button" class="myub-ctrl end" onclick="MyUBCalls.endCall()"><div class="myub-ctrl-btn"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z"/></svg></div><span>End</span></button>' +
                    '</div>' +
                    '<div class="myub-control-bar" id="myubIncomingActions" style="display:none">' +
                        '<button type="button" class="myub-ctrl end" onclick="MyUBCalls.declineCall()"><div class="myub-ctrl-btn"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z"/></svg></div><span>Decline</span></button>' +
                        '<button type="button" class="myub-ctrl accept" onclick="MyUBCalls.acceptCall()"><div class="myub-ctrl-btn"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg></div><span>Accept</span></button>' +
                    '</div>' +
                '</div>' +
            '</div>' +
        '</div>';

    function getInitials(name) {
        if (!name) return '?';
        return String(name).split(' ').map(function (n) { return n[0]; }).join('').toUpperCase().slice(0, 2);
    }

    function injectStyles() {
        if (document.getElementById('myub-call-styles')) return;
        var style = document.createElement('style');
        style.id = 'myub-call-styles';
        style.textContent = callStyles;
        document.head.appendChild(style);
    }

    function injectHTML() {
        if (document.getElementById('myubIncomingCallToast')) return;
        var container = document.createElement('div');
        container.innerHTML = callToastHTML + callModalHTML;
        document.body.appendChild(container);
    }

    function notifyPeerReady() {
        peerReady = true;
        var waiters = peerReadyWaiters.splice(0);
        waiters.forEach(function (fn) { try { fn(); } catch (_) {} });
    }

    function waitForPeerReady(timeoutMs) {
        return new Promise(function (resolve, reject) {
            if (peer && peerReady && !peer.destroyed) {
                resolve(peer);
                return;
            }
            var timer = setTimeout(function () {
                reject(new Error('Call service is taking too long to connect. Try again.'));
            }, timeoutMs || 12000);
            peerReadyWaiters.push(function () {
                clearTimeout(timer);
                resolve(peer);
            });
            if (!peer || peer.destroyed) initPeerJS(true);
        });
    }

    function initPeerJS(force) {
        if (!currentUser) return;
        if (peer && !peer.destroyed && !force) return;
        if (typeof Peer === 'undefined') return;

        peerReady = false;
        try {
            if (peer && !peer.destroyed) peer.destroy();
        } catch (_) {}

        var id = peerIdFor(currentUser.id);
        peer = new Peer(id, {
            debug: 0,
            config: ICE_CONFIG,
            reliable: true
        });

        peer.on('open', function () {
            notifyPeerReady();
        });

        peer.on('call', function (call) {
            pendingRemoteCall = call;
            currentCall = call;
            if (localStream && incomingCallData) {
                try {
                    call.answer(localStream);
                    setupCallHandlers(call);
                } catch (_) {}
            }
        });

        peer.on('error', function (err) {
            var type = (err && err.type) || 'unknown';
            if (type === 'peer-unavailable') {
                showToast('That person is offline or not ready for calls', 'error');
                endCall();
                return;
            }
            if (type === 'unavailable-id') {
                // Another tab owns this id — retry after brief delay
                setTimeout(function () { initPeerJS(true); }, 800);
                return;
            }
            if (type === 'network' || type === 'server-error' || type === 'socket-error') {
                showToast('Call network issue — reconnecting…', 'error');
                setTimeout(function () { initPeerJS(true); }, 1200);
                return;
            }
            showToast('Call error: ' + type, 'error');
        });

        peer.on('disconnected', function () {
            peerReady = false;
            try { if (peer && !peer.destroyed) peer.reconnect(); } catch (_) {}
        });

        peer.on('close', function () {
            peerReady = false;
        });
    }

    function subscribeToCallSignals() {
        if (!currentUser || !supabaseClient) return;

        supabaseClient.channel('myub_call_signals_' + currentUser.id)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'call_signals',
                filter: 'receiver_id=eq.' + currentUser.id
            }, async function (payload) {
                var signal = payload.new;
                if (signal.signal_type === 'call_request' && !currentCall && !incomingCallData) {
                    var result = await supabaseClient.from('profiles')
                        .select('full_name, first_name, last_name, avatar_url')
                        .eq('id', signal.caller_id)
                        .maybeSingle();
                    var caller = result.data || {};
                    var name = caller.full_name || ((caller.first_name || '') + ' ' + (caller.last_name || '')).trim() || 'Unknown';
                    incomingCallData = {
                        callerId: signal.caller_id,
                        callerName: name,
                        callerAvatar: caller.avatar_url,
                        isVideo: !!signal.is_video,
                        signalId: signal.id
                    };
                    activePeerName = name;
                    showIncomingCallToast(incomingCallData);
                } else if (signal.signal_type === 'call_accepted') {
                    setStatus('Connected', true);
                } else if (signal.signal_type === 'call_declined' || signal.signal_type === 'call_ended') {
                    if (currentCall || incomingCallData) {
                        showToast('Call ended', 'info');
                        cleanupCall();
                        hideCallModal();
                        hideIncomingCallToast();
                    }
                }
            })
            .subscribe();
    }

    function showIncomingCallToast(data) {
        playRingtone();
        var toast = document.getElementById('myubIncomingCallToast');
        var avatar = document.getElementById('myubToastAvatar');
        var name = document.getElementById('myubToastName');
        var type = document.getElementById('myubToastType');
        if (data.callerAvatar) avatar.innerHTML = '<img src="' + data.callerAvatar + '" alt="">';
        else avatar.innerHTML = '<span>' + getInitials(data.callerName) + '</span>';
        name.textContent = data.callerName;
        type.innerHTML = data.isVideo
            ? '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg><span>Incoming video call</span>'
            : '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg><span>Incoming voice call</span>';
        toast.classList.add('show');
        setTimeout(function () {
            if (incomingCallData && toast.classList.contains('show')) declineCall();
        }, 30000);
    }

    function hideIncomingCallToast() {
        var toast = document.getElementById('myubIncomingCallToast');
        if (toast) toast.classList.remove('show');
    }

    function setStatus(text, connected) {
        ['myubModalStatus', 'myubVideoStatus'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            el.textContent = text;
            el.classList.toggle('connected', !!connected);
        });
        var dot = document.getElementById('myubCallBadgeDot');
        var badge = document.getElementById('myubCallBadgeText');
        if (dot) dot.classList.toggle('ringing', !connected);
        if (badge) badge.textContent = connected ? 'Connected' : (isVideoCall ? 'Video call' : 'Voice call');
    }

    function setPeerDisplay(name, avatarUrl) {
        activePeerName = name || 'User';
        ['myubModalName', 'myubVideoName'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.textContent = activePeerName;
        });
        var avatar = document.getElementById('myubModalAvatar');
        if (!avatar) return;
        if (avatarUrl) avatar.innerHTML = '<img src="' + avatarUrl + '" alt="">';
        else avatar.innerHTML = '<span>' + getInitials(activePeerName) + '</span>';
    }

    function showCallModal(isIncoming) {
        var modal = document.getElementById('myubCallModal');
        var stage = document.getElementById('myubCallStage');
        var videoContainer = document.getElementById('myubVideoContainer');
        var voicePanel = document.getElementById('myubVoicePanel');
        var videoToggle = document.getElementById('myubVideoToggleBtn');
        var outgoingActions = document.getElementById('myubOutgoingActions');
        var incomingActions = document.getElementById('myubIncomingActions');
        var data = incomingCallData;
        if (!data) return;

        setPeerDisplay(data.callerName, data.callerAvatar);
        isVideoCall = !!data.isVideo;
        stage.classList.toggle('is-video', isVideoCall);
        videoContainer.classList.toggle('show', isVideoCall);
        voicePanel.classList.toggle('hide', isVideoCall);
        videoToggle.classList.toggle('hidden', !isVideoCall);
        document.getElementById('myubModalAvatar').classList.toggle('ringing', !!isIncoming);

        setStatus(
            isIncoming
                ? (isVideoCall ? 'Incoming video call…' : 'Incoming voice call…')
                : 'Calling…',
            false
        );

        outgoingActions.style.display = isIncoming ? 'none' : 'flex';
        incomingActions.style.display = isIncoming ? 'flex' : 'none';
        document.getElementById('myubModalTimer').textContent = '00:00';

        isMuted = false;
        isVideoOff = false;
        updateMuteUI();
        updateVideoUI();
        modal.classList.add('show');
    }

    function hideCallModal() {
        var modal = document.getElementById('myubCallModal');
        if (modal) modal.classList.remove('show');
    }

    async function acceptCall() {
        stopRingtone();
        hideIncomingCallToast();
        if (!incomingCallData) return;

        try {
            await waitForPeerReady(12000);
            localStream = await navigator.mediaDevices.getUserMedia(mediaConstraints(incomingCallData.isVideo));
            isVideoCall = !!incomingCallData.isVideo;

            if (isVideoCall) {
                document.getElementById('myubLocalVideo').srcObject = localStream;
            }

            var call = currentCall || pendingRemoteCall;
            if (call) {
                call.answer(localStream);
                setupCallHandlers(call);
            }

            showCallModal(false);
            document.getElementById('myubModalAvatar').classList.remove('ringing');
            setStatus('Connected', true);
            document.getElementById('myubOutgoingActions').style.display = 'flex';
            document.getElementById('myubIncomingActions').style.display = 'none';
            startCallTimer();

            await supabaseClient.from('call_signals').insert({
                caller_id: currentUser.id,
                receiver_id: incomingCallData.callerId,
                signal_type: 'call_accepted',
                is_video: incomingCallData.isVideo
            });
        } catch (err) {
            showToast(err && err.message ? err.message : 'Failed to accept call', 'error');
            declineCall();
        }
    }

    async function declineCall() {
        stopRingtone();
        hideIncomingCallToast();
        hideCallModal();
        if (incomingCallData) {
            try {
                await supabaseClient.from('call_signals').insert({
                    caller_id: currentUser.id,
                    receiver_id: incomingCallData.callerId,
                    signal_type: 'call_declined',
                    is_video: !!incomingCallData.isVideo
                });
            } catch (_) {}
        }
        cleanupCall();
        incomingCallData = null;
    }

    async function endCall() {
        stopRingtone();
        if (incomingCallData && currentUser) {
            try {
                await supabaseClient.from('call_signals').insert({
                    caller_id: currentUser.id,
                    receiver_id: incomingCallData.callerId,
                    signal_type: 'call_ended',
                    is_video: isVideoCall
                });
            } catch (_) {}
        }
        cleanupCall();
        hideCallModal();
        hideIncomingCallToast();
    }

    function setupCallHandlers(call) {
        currentCall = call;
        call.on('stream', function (remoteStream) {
            var remoteVideo = document.getElementById('myubRemoteVideo');
            if (remoteVideo) remoteVideo.srcObject = remoteStream;
            var placeholder = document.getElementById('myubVideoPlaceholder');
            if (placeholder) placeholder.style.display = 'none';
            document.getElementById('myubModalAvatar').classList.remove('ringing');
            setStatus('Connected', true);
            startCallTimer();
        });
        call.on('close', function () {
            showToast('Call ended', 'info');
            cleanupCall();
            hideCallModal();
        });
        call.on('error', function () {
            showToast('Call connection lost', 'error');
            cleanupCall();
            hideCallModal();
        });
    }

    function cleanupCall() {
        if (localStream) {
            localStream.getTracks().forEach(function (track) { track.stop(); });
            localStream = null;
        }
        if (currentCall) {
            try { currentCall.close(); } catch (_) {}
            currentCall = null;
        }
        pendingRemoteCall = null;
        stopCallTimer();
        var localVideo = document.getElementById('myubLocalVideo');
        var remoteVideo = document.getElementById('myubRemoteVideo');
        if (localVideo) localVideo.srcObject = null;
        if (remoteVideo) remoteVideo.srcObject = null;
        var placeholder = document.getElementById('myubVideoPlaceholder');
        if (placeholder) placeholder.style.display = 'flex';
        incomingCallData = null;
        isMuted = false;
        isVideoOff = false;
    }

    function toggleMute() {
        if (!localStream) return;
        isMuted = !isMuted;
        localStream.getAudioTracks().forEach(function (track) { track.enabled = !isMuted; });
        updateMuteUI();
    }

    function updateMuteUI() {
        var btn = document.getElementById('myubMuteBtn');
        var iconOn = document.getElementById('myubMuteIcon');
        var iconOff = document.getElementById('myubMuteIconOff');
        if (btn) btn.classList.toggle('active', isMuted);
        if (iconOn) iconOn.style.display = isMuted ? 'none' : 'block';
        if (iconOff) iconOff.style.display = isMuted ? 'block' : 'none';
    }

    function toggleVideo() {
        if (!localStream) return;
        isVideoOff = !isVideoOff;
        localStream.getVideoTracks().forEach(function (track) { track.enabled = !isVideoOff; });
        updateVideoUI();
    }

    function updateVideoUI() {
        var btn = document.getElementById('myubVideoToggleBtn');
        var iconOn = document.getElementById('myubVideoIcon');
        var iconOff = document.getElementById('myubVideoIconOff');
        if (btn) btn.classList.toggle('active', isVideoOff);
        if (iconOn) iconOn.style.display = isVideoOff ? 'none' : 'block';
        if (iconOff) iconOff.style.display = isVideoOff ? 'block' : 'none';
    }

    function startCallTimer() {
        if (callTimer) return;
        callSeconds = 0;
        updateTimerDisplay();
        callTimer = setInterval(function () {
            callSeconds += 1;
            updateTimerDisplay();
        }, 1000);
    }

    function stopCallTimer() {
        if (callTimer) clearInterval(callTimer);
        callTimer = null;
        callSeconds = 0;
    }

    function updateTimerDisplay() {
        var timer = document.getElementById('myubModalTimer');
        if (!timer) return;
        var m = Math.floor(callSeconds / 60);
        var s = callSeconds % 60;
        timer.textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    function playRingtone() {
        try {
            var ctx = new (window.AudioContext || window.webkitAudioContext)();
            var osc = ctx.createOscillator();
            var gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = 440;
            osc.type = 'sine';
            gain.gain.value = 0.08;
            osc.start();
            callRingtone = {
                ctx: ctx,
                osc: osc,
                gain: gain,
                interval: setInterval(function () {
                    gain.gain.value = gain.gain.value > 0 ? 0 : 0.08;
                }, 500)
            };
            setTimeout(function () { if (callRingtone) stopRingtone(); }, 30000);
        } catch (_) {}
    }

    function stopRingtone() {
        if (!callRingtone) return;
        try {
            clearInterval(callRingtone.interval);
            callRingtone.osc.stop();
            callRingtone.ctx.close();
        } catch (_) {}
        callRingtone = null;
    }

    function showToast(message, type) {
        var existingToast = document.getElementById('toast') || document.querySelector('.toast');
        if (existingToast) {
            existingToast.textContent = message;
            existingToast.className = 'toast ' + (type || 'info') + ' show';
            setTimeout(function () { existingToast.classList.remove('show'); }, 3000);
            return;
        }
        var toast = document.getElementById('myub-call-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'myub-call-toast';
            toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#102a43;color:#fff;padding:14px 24px;border-radius:12px;font:600 14px Source Sans 3,sans-serif;z-index:99999;opacity:0;transition:opacity .3s;box-shadow:0 12px 30px rgba(0,0,0,.25)';
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.style.opacity = '1';
        setTimeout(function () { toast.style.opacity = '0'; }, 3200);
    }

    function init(supabase) {
        if (isInitialized) return;
        supabaseClient = supabase;
        supabase.auth.getSession().then(function (res) {
            var session = res.data && res.data.session;
            if (!session) return;
            currentUser = session.user;
            injectStyles();
            injectHTML();

            function boot() {
                initPeerJS(false);
                subscribeToCallSignals();
                isInitialized = true;
            }

            if (typeof Peer === 'undefined') {
                var script = document.createElement('script');
                script.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
                script.integrity = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
                script.crossOrigin = 'anonymous';
                script.onload = boot;
                script.onerror = function () { showToast('Could not load call service', 'error'); };
                document.head.appendChild(script);
            } else {
                boot();
            }
        });
    }

    async function startCall(targetUser, withVideo) {
        if (!targetUser || !supabaseClient) return;
        if (!targetUser.id) {
            showToast('Cannot call this user', 'error');
            return;
        }

        isVideoCall = !!withVideo;
        incomingCallData = {
            callerId: targetUser.id,
            callerName: targetUser.full_name || targetUser.name ||
                ((targetUser.first_name || '') + ' ' + (targetUser.last_name || '')).trim() || 'User',
            callerAvatar: targetUser.avatar_url,
            isVideo: !!withVideo
        };

        try {
            await waitForPeerReady(12000);
            localStream = await navigator.mediaDevices.getUserMedia(mediaConstraints(withVideo));
            showCallModal(false);

            if (withVideo) {
                document.getElementById('myubLocalVideo').srcObject = localStream;
            }

            await supabaseClient.from('call_signals').insert({
                caller_id: currentUser.id,
                receiver_id: targetUser.id,
                signal_type: 'call_request',
                is_video: !!withVideo
            });

            var targetPeerId = peerIdFor(targetUser.id);
            currentCall = peer.call(targetPeerId, localStream, {
                metadata: { from: currentUser.id, video: !!withVideo }
            });

            if (!currentCall) {
                showToast('Failed to connect', 'error');
                cleanupCall();
                hideCallModal();
                return;
            }
            setupCallHandlers(currentCall);
        } catch (err) {
            if (err && err.name === 'NotAllowedError') {
                showToast('Allow microphone' + (withVideo ? ' and camera' : '') + ' access', 'error');
            } else if (err && err.name === 'NotFoundError') {
                showToast('No camera/microphone found on this device', 'error');
            } else {
                showToast((err && err.message) || 'Failed to start call', 'error');
            }
            cleanupCall();
            hideCallModal();
        }
    }

    window.MyUBCalls = {
        init: init,
        startCall: startCall,
        acceptCall: acceptCall,
        declineCall: declineCall,
        endCall: endCall,
        toggleMute: toggleMute,
        toggleVideo: toggleVideo
    };

    window.ensureMyUBCalls = function (client, attempts) {
        if (!client) return;
        attempts = attempts || 0;
        if (window.MyUBCalls && typeof window.MyUBCalls.init === 'function') {
            window.MyUBCalls.init(client);
            return;
        }
        if (attempts < 60) {
            setTimeout(function () { window.ensureMyUBCalls(client, attempts + 1); }, 100);
        }
    };
})();
