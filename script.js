const logEl = document.getElementById("log");
const localVideo = document.getElementById("localVideo");
const remoteVideo = document.getElementById("remoteVideo");
const startBtn = document.getElementById("startBtn");
const hangupBtn = document.getElementById("hangupBtn");

// Use your deployed Render Web Service URL with wss://
const SIGNAL_URL = "wss://webrtc-signal.onrender.com";

let ws;
let pc;
let localStream;

function log(msg) {
  console.log(msg);
  logEl.textContent += msg + "\n";
}

function createPeer() {
  pc = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
  });

  pc.onicecandidate = (e) => {
    if (e.candidate) ws.send(JSON.stringify({ type: "candidate", candidate: e.candidate }));
  };

  pc.ontrack = (e) => {
    if (!remoteVideo.srcObject || remoteVideo.srcObject.id !== e.streams[0].id) {
      remoteVideo.srcObject = e.streams[0];
    }
  };

  pc.onconnectionstatechange = () => log("PeerConnection state: " + pc.connectionState);
}

async function getMedia() {
  localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  localVideo.srcObject = localStream;
}

function ensureWS() {
  return new Promise((resolve, reject) => {
    if (ws && ws.readyState === WebSocket.OPEN) return resolve();
    ws = new WebSocket(SIGNAL_URL);
    ws.onopen = () => { log("WS connected"); resolve(); };
    ws.onerror = (e) => reject(e);
    ws.onmessage = async (ev) => {
      const data = JSON.parse(ev.data);
      if (!pc) createPeer();

      if (data.type === "offer") {
        log("Received offer");
        await getMedia();
        localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
        await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: "answer", answer }));
        startBtn.disabled = true;
        hangupBtn.disabled = false;
      } else if (data.type === "answer") {
        log("Received answer");
        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
      } else if (data.type === "candidate") {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (err) {
          log("Error adding ICE candidate: " + err.message);
        }
      }
    };
  });
}

startBtn.onclick = async () => {
  try {
    await ensureWS();
    createPeer();
    await getMedia();
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ws.send(JSON.stringify({ type: "offer", offer }));

    startBtn.disabled = true;
    hangupBtn.disabled = false;
    log("Offer sent. Open this page on another device/browser.");
  } catch (e) {
    log("Start error: " + (e && e.message ? e.message : JSON.stringify(e)));
  }
};

hangupBtn.onclick = () => {
  if (pc) {
    pc.getSenders().forEach(s => { try { s.track && s.track.stop(); } catch {} });
    pc.close();
    pc = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }
  remoteVideo.srcObject = null;
  localVideo.srcObject = null;
  startBtn.disabled = false;
  hangupBtn.disabled = true;
  log("Call ended");
};
