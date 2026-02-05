const { 
    default: makeWASocket, 
    useMultiFileAuthState, 
    DisconnectReason, 
    fetchLatestBaileysVersion, 
    makeCacheableSignalKeyStore 
} = require("@whiskeysockets/baileys");
const pino = require("pino");
const { Boom } = require("@hapi/boom");
const config = require("./config");

async function startBot() {
    // Setup Auth
    const { state, saveCreds } = await useMultiFileAuthState('session_prime');
    const { version } = await fetchLatestBaileysVersion();

    const socket = makeWASocket({
        version,
        logger: pino({ level: 'silent' }), // Biar log gak penuh
        printQRInTerminal: false,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.creds, pino({ level: 'silent' })),
        },
        // Browser FF Ori (biar lebih aman)
        browser: ["Chrome (Android)", "Chrome", "20.0.04"],
        
        // --- OPTIMASI BIAR GAK RESTART ---
        syncFullHistory: false,      // WAJIB: Jangan download chat lama
        markOnlineOnConnect: true,   // Langsung online pas konek
        connectTimeoutMs: 60000,     // Tunggu 1 menit sebelum timeout
        defaultQueryTimeoutMs: 0,    // Hilangkan limit query awal
        keepAliveIntervalMs: 10000,  // Cek koneksi tiap 10 detik
        generateHighQualityLinkPreview: false, // Biar gak makan RAM
    });

    // Logika Pairing Code
    if (!socket.authState.creds.registered) {
        const phoneNumber = config.pairingNumber;
        setTimeout(async () => {
            let code = await socket.requestPairingCode(phoneNumber);
            code = code?.match(/.{1,4}/g)?.join("-") || code;
            console.log("========================================");
            console.log("KODE PAIRING LO: " + code);
            console.log("========================================");
        }, 5000); // Kasih jeda 5 detik biar sistem siap
    }

    // Handle Pesan Masuk
    socket.ev.on("messages.upsert", async (m) => {
        const msg = m.messages[0];
        if (!msg.message || msg.key.fromMe) return;
        const from = msg.key.remoteJid;
        const body = msg.message.conversation || msg.message.extendedTextMessage?.text;

        if (body?.toLowerCase() === "p") {
            await socket.sendMessage(from, { text: "Halo Bro! Bot Prime sudah aktif." });
        }
    });

    // Handle Koneksi
    socket.ev.on("connection.update", (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === "close") {
            const shouldReconnect = (lastDisconnect.error instanceof Boom)?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) {
                console.log("Koneksi terputus, restart otomatis...");
                startBot();
            }
        } else if (connection === "open") {
            console.log("========================================");
            console.log("BOT SUDAH TERHUBUNG LEK");
            console.log("========================================");
        }
    });

    socket.ev.on("creds.update", saveCreds);
}

// Tambahkan penanganan error global biar gak lari ke restart loop
process.on('uncaughtException', (err) => console.error("Error Terdeteksi: ", err));

startBot();
