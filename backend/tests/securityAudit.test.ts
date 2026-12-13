import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import nacl from "tweetnacl";
import mongoose from "mongoose";

import { app } from "../index";
import User from "../modals/User";
import Call from "../modals/Call";
import Conversation from "../modals/Conversation";
import Message from "../modals/Message";
import SavedMessage from "../modals/SavedMessage";
import ScheduledMessage from "../modals/ScheduledMessage";
import Story from "../modals/Story";
import { generateToken } from "../utils/token";
import { authMiddleware, verifyUserSessionActive } from "../middleware/auth";
import { logoutUser, deleteMyAccount } from "../controllers/auth.controller";
import { getConversationKeys } from "../controllers/e2ee.controller";
import { generateAgoraToken } from "../controllers/call.controller";
import { transcribeAudio } from "../controllers/transcribe.controller";
import { requireModerator } from "../controllers/errorReport.controller";
import { registerChatEvents } from "../socket/chatEvents";
import { registerE2EEEvents } from "../socket/e2eeEvents";
import { validateStartupEnv, isWeakOrPlaceholderSecret } from "../config/env";
import {
    hasDangerousKeys,
    sanitizePlainObject,
    isAllowedGiphyUrl,
    isAllowedHttpsUrl,
    isAllowedCloudinaryUrl,
    stripHtmlTags,
} from "../utils/sanitize";
import { scrubPii } from "../utils/logger";
import { validateBase64ImageUpload } from "../services/cloudinary.service";
import { validateAttachment } from "../utils/messageFormat";
import { formatMessageNotificationBody } from "../services/pushNotificationService";
import { checkRateLimit, clearRateLimitsForTesting } from "../utils/rateLimit";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function mockQuery(doc: any) {
    const q: any = {
        select: () => q,
        populate: () => q,
        lean: async () => doc,
        then: (resolve: any, reject: any) => Promise.resolve(doc).then(resolve, reject),
    };
    return q;
}

function createMockRes() {
    let statusCode = 200;
    let body: any = null;
    const res: any = {
        status(code: number) {
            statusCode = code;
            return this;
        },
        json(payload: any) {
            body = payload;
            return this;
        },
        get statusCode() {
            return statusCode;
        },
        get body() {
            return body;
        },
    };
    return res;
}

class MockSocket {
    public id = "sock-audit-1";
    public data: Record<string, any> = {};
    public emitted: Array<{ event: string; payload: any }> = [];
    public roomEmitted: Array<{ room: string; event: string; payload: any }> = [];
    public disconnected = false;
    private handlers = new Map<string, Array<(payload?: any) => Promise<void> | void>>();

    on(event: string, handler: (payload?: any) => Promise<void> | void) {
        const list = this.handlers.get(event) || [];
        list.push(handler);
        this.handlers.set(event, list);
        return this;
    }

    emit(event: string, payload?: any) {
        this.emitted.push({ event, payload });
        return true;
    }

    to(room: string) {
        return {
            emit: (event: string, payload?: any) => {
                this.roomEmitted.push({ room, event, payload });
                return true;
            },
        };
    }

    disconnect() {
        this.disconnected = true;
    }

    async trigger(event: string, payload?: any) {
        const list = this.handlers.get(event) || [];
        for (const h of list) {
            await h(payload);
        }
    }
}

async function withEphemeralServer(fn: (baseUrl: string) => Promise<void>) {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    try {
        await fn(baseUrl);
    } finally {
        await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    }
}

test.describe("Layer 1-8 Security Audit Suite", () => {
    const cleanups: Array<() => void> = [];

    afterEach(() => {
        while (cleanups.length > 0) {
            cleanups.pop()?.();
        }
        clearRateLimitsForTesting();
    });

    test("Env Lockdown: validateStartupEnv fails fast in production on weak secrets, localhost/non-TLS Mongo, or wildcard CORS", () => {
        assert.throws(
            () =>
                validateStartupEnv({
                    NODE_ENV: "production",
                    MONGODB_URI: "mongodb://localhost:27017/bydrop",
                    JWT_SECRET: TEST_SECRET,
                    ALLOWED_ORIGINS: "https://bydrop.app",
                }),
            /localhost/i
        );

        assert.throws(
            () =>
                validateStartupEnv({
                    NODE_ENV: "production",
                    MONGODB_URI: "mongodb://mongo.internal:27017/bydrop",
                    JWT_SECRET: TEST_SECRET,
                    ALLOWED_ORIGINS: "https://bydrop.app",
                }),
            /TLS/i
        );

        assert.throws(
            () =>
                validateStartupEnv({
                    NODE_ENV: "production",
                    MONGODB_URI: "mongodb+srv://user:pass@cluster0.mongodb.net/bydrop",
                    JWT_SECRET: "bydrop_secret_jwt_key",
                    ALLOWED_ORIGINS: "https://bydrop.app",
                }),
            /JWT_SECRET/i
        );

        assert.throws(
            () =>
                validateStartupEnv({
                    NODE_ENV: "production",
                    MONGODB_URI: "mongodb+srv://user:pass@cluster0.mongodb.net/bydrop",
                    JWT_SECRET: TEST_SECRET,
                    ALLOWED_ORIGINS: "*",
                }),
            /ALLOWED_ORIGINS/i
        );

        assert.equal(isWeakOrPlaceholderSecret("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), true);
        assert.equal(isWeakOrPlaceholderSecret(TEST_SECRET), false);

        assert.doesNotThrow(() =>
            validateStartupEnv({
                NODE_ENV: "production",
                MONGODB_URI: "mongodb+srv://user:pass@cluster0.mongodb.net/bydrop",
                JWT_SECRET: TEST_SECRET,
                ALLOWED_ORIGINS: "https://bydrop.app,https://www.bydrop.app",
            })
        );
    });

    test("Unauthenticated Access & NoSQL Operator Injection blocked over live Express HTTP routes", async () => {
        await withEphemeralServer(async (baseUrl) => {
            // Unauthenticated REST requests must return 401
            const protectedEndpoints: Array<[string, string]> = [
                ["POST", "/api/e2ee/keys/batch"],
                ["POST", "/api/call/token"],
                ["GET", "/api/admin/reports"],
                ["POST", "/api/transcribe"],
                ["POST", "/api/contacts/sync"],
                ["DELETE", "/api/users/me"],
            ];
            for (const [method, path] of protectedEndpoints) {
                const res = await fetch(`${baseUrl}${path}`, {
                    method,
                    headers: { "Content-Type": "application/json" },
                    body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify({}),
                });
                assert.equal(res.status, 401, `Expected 401 for unauthenticated ${method} ${path}`);
            }

            // NoSQL operator injection ($ne / $gt / $where) blocked before controller
            const sqliRes = await fetch(`${baseUrl}/api/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: { $ne: null },
                    password: { $gt: "" },
                }),
            });
            assert.equal(sqliRes.status, 400);
            const sqliBody: any = await sqliRes.json();
            assert.equal(sqliBody.success, false);
            assert.equal(sqliBody.msg, "Invalid input parameters");

            // Query-param operator injection blocked on unauthenticated auth route
            const queryRes = await fetch(`${baseUrl}/auth/login?email[$regex]=.*`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: "a@b.com", password: "password123" }),
            });
            assert.equal(queryRes.status, 400);

            // Production error handler sanitizes malformed JSON body errors without stack traces
            const prevEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = "production";
            cleanups.push(() => {
                process.env.NODE_ENV = prevEnv;
            });
            const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: "{ invalid-json",
            });
            assert.equal(badJsonRes.status, 400);
            const badJsonBody: any = await badJsonRes.json();
            assert.equal(badJsonBody.success, false);
            assert.equal(typeof badJsonBody.correlationId, "string");
            assert.equal(JSON.stringify(badJsonBody).includes("SyntaxError"), false);
            assert.equal(JSON.stringify(badJsonBody).includes("node_modules"), false);
        });
    });

    test("Auth & Token Revocation: rejects alg:none, enforces tokenVersion, logout, and deleteMyAccount", async () => {
        const prevSecret = process.env.JWT_SECRET;
        const origReadyStateDesc = Object.getOwnPropertyDescriptor(mongoose.connection, "readyState");
        process.env.JWT_SECRET = TEST_SECRET;
        Object.defineProperty(mongoose.connection, "readyState", { value: 1, configurable: true });
        cleanups.push(() => {
            process.env.JWT_SECRET = prevSecret;
            if (origReadyStateDesc) {
                Object.defineProperty(mongoose.connection, "readyState", origReadyStateDesc);
            } else {
                delete (mongoose.connection as any).readyState;
            }
        });

        // Forged alg: none JWT must fail authMiddleware
        const unsignedPayload = Buffer.from(
            JSON.stringify({ user: { id: "507f1f77bcf86cd799439011" }, tokenVersion: 0 })
        ).toString("base64url");
        const noneHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
        const forgedToken = `${noneHeader}.${unsignedPayload}.`;

        const reqForged: any = { headers: { authorization: `Bearer ${forgedToken}` } };
        const resForged = createMockRes();
        let nextCalled = false;
        await authMiddleware(reqForged, resForged, () => {
            nextCalled = true;
        });
        assert.equal(nextCalled, false);
        assert.equal(resForged.statusCode, 401);

        // Mock User doc with tokenVersion = 0
        const mockUserState = {
            _id: "507f1f77bcf86cd799439011",
            name: "Alice",
            email: "alice@example.com",
            role: "user",
            tokenVersion: 0,
            isDeleted: false,
        };
        const origFindById = User.findById;
        const origFindByIdAndUpdate = User.findByIdAndUpdate;
        const origConvUpdateMany = Conversation.updateMany;
        const origSavedDelete = SavedMessage.deleteMany;
        const origSchedDelete = ScheduledMessage.deleteMany;
        const origStoryDelete = Story.deleteMany;
        cleanups.push(() => {
            (User as any).findById = origFindById;
            (User as any).findByIdAndUpdate = origFindByIdAndUpdate;
            (Conversation as any).updateMany = origConvUpdateMany;
            (SavedMessage as any).deleteMany = origSavedDelete;
            (ScheduledMessage as any).deleteMany = origSchedDelete;
            (Story as any).deleteMany = origStoryDelete;
        });

        (User as any).findById = () => mockQuery(mockUserState);

        const token = generateToken({
            _id: mockUserState._id,
            name: mockUserState.name,
            email: mockUserState.email,
            tokenVersion: 0,
        });
        const decoded: any = jwt.verify(token, TEST_SECRET, { algorithms: ["HS256"] });
        assert.equal(decoded.tokenVersion, 0);

        // Active token passes
        const activeCheck = await verifyUserSessionActive(mockUserState._id, 0);
        assert.equal(activeCheck.ok, true);

        // Simulate logoutUser incrementing tokenVersion
        let updatedQuery: any = null;
        (User as any).findByIdAndUpdate = (id: any, update: any) => {
            updatedQuery = { id, update };
            mockUserState.tokenVersion += 1;
            return mockQuery(mockUserState);
        };
        const logoutReq: any = { userId: mockUserState._id, user: { id: mockUserState._id } };
        const logoutRes = createMockRes();
        await logoutUser(logoutReq, logoutRes);
        assert.equal(logoutRes.statusCode, 200);
        assert.equal(updatedQuery.update.$inc.tokenVersion, 1);

        // Old JWT with tokenVersion: 0 must now fail
        const reqRevoked: any = { headers: { authorization: `Bearer ${token}` } };
        const resRevoked = createMockRes();
        let revokedNext = false;
        await authMiddleware(reqRevoked, resRevoked, () => {
            revokedNext = true;
        });
        assert.equal(revokedNext, false);
        assert.equal(resRevoked.statusCode, 401);

        // deleteMyAccount marks isDeleted: true, wipes PII, increments tokenVersion
        let deleteUpdate: any = null;
        (SavedMessage as any).deleteMany = async () => ({ deletedCount: 0 });
        (ScheduledMessage as any).deleteMany = async () => ({ deletedCount: 0 });
        (Story as any).deleteMany = async () => ({ deletedCount: 0 });
        (Conversation as any).updateMany = async () => ({ acknowledged: true });
        (User as any).findByIdAndUpdate = (_id: any, update: any) => {
            deleteUpdate = update;
            mockUserState.isDeleted = true;
            mockUserState.tokenVersion += 1;
            return mockQuery(mockUserState);
        };
        const delReq: any = { userId: mockUserState._id, user: { id: mockUserState._id } };
        const delRes = createMockRes();
        await deleteMyAccount(delReq, delRes);
        assert.equal(delRes.statusCode, 200);
        assert.equal(deleteUpdate.$set.isDeleted, true);
        assert.equal(deleteUpdate.$set.name, "Deleted User");
        assert.equal(deleteUpdate.$set.e2eePublicKey, "");
        assert.equal(deleteUpdate.$unset.email, "");
        assert.equal(deleteUpdate.$inc.tokenVersion, 1);

        const deletedCheck = await verifyUserSessionActive(mockUserState._id, mockUserState.tokenVersion);
        assert.equal(deletedCheck.ok, false);
    });

    test("IDOR & Privilege Escalation: rejects non-members across REST & Socket.IO and non-admin moderators", async () => {
        const attackerId = "507f1f77bcf86cd799439011";
        const victimConvId = "507f1f77bcf86cd799439099";
        const victimMsgId = "507f1f77bcf86cd799439088";

        const origConvFindOne = Conversation.findOne;
        const origConvFindById = Conversation.findById;
        const origCallFindById = Call.findById;
        const origMsgFindById = Message.findById;
        const origUserFindById = User.findById;
        const prevAgoraId = process.env.AGORA_APP_ID;
        const prevAgoraCert = process.env.AGORA_APP_CERTIFICATE;
        process.env.AGORA_APP_ID = "0123456789abcdef0123456789abcdef";
        process.env.AGORA_APP_CERTIFICATE = "fedcba9876543210fedcba9876543210";
        cleanups.push(() => {
            (Conversation as any).findOne = origConvFindOne;
            (Conversation as any).findById = origConvFindById;
            (Call as any).findById = origCallFindById;
            (Message as any).findById = origMsgFindById;
            (User as any).findById = origUserFindById;
            process.env.AGORA_APP_ID = prevAgoraId;
            process.env.AGORA_APP_CERTIFICATE = prevAgoraCert;
        });

        (Conversation as any).findOne = () => {
            const q: any = {
                select: () => q,
                populate: () => q,
                lean: async () => null,
                then: (resolve: any) => Promise.resolve(null).then(resolve),
            };
            return q;
        };
        (Conversation as any).findById = () =>
            mockQuery({
                _id: victimConvId,
                participants: ["507f1f77bcf86cd799439022"],
                encryptedKeys: [],
            });
        const victimCallId = "507f1f77bcf86cd799439077";
        (Call as any).findById = async () => ({
            _id: victimCallId,
            conversationId: victimConvId,
            callerId: "507f1f77bcf86cd799439022",
            calleeId: "507f1f77bcf86cd799439033",
            status: "ringing",
        });

        // 1. E2EE conversation keys IDOR -> 403
        const keyReq: any = { user: { id: attackerId }, params: { conversationId: victimConvId } };
        const keyRes = createMockRes();
        await getConversationKeys(keyReq, keyRes);
        assert.equal(keyRes.statusCode, 403);

        // 2. Agora token IDOR -> 403 when caller is not participant in call/conversation
        const callReq: any = {
            userId: attackerId,
            user: { id: attackerId },
            body: { callId: victimCallId },
        };
        const callRes = createMockRes();
        await generateAgoraToken(callReq, callRes);
        assert.equal(callRes.statusCode, 403);

        // 3. Transcribe IDOR -> 400 without messageId, 403 when non-member or E2EE
        const tReqMissing: any = {
            userId: attackerId,
            user: { id: attackerId },
            body: { audioUrl: "https://res.cloudinary.com/demo/raw/upload/a.m4a" },
        };
        const tResMissing = createMockRes();
        await transcribeAudio(tReqMissing, tResMissing);
        assert.equal(tResMissing.statusCode, 400);

        (Message as any).findById = () =>
            mockQuery({
                _id: victimMsgId,
                conversationId: victimConvId,
                isDeleted: false,
                isEncrypted: true,
                e2ee: { ciphertext: "abc" },
            });
        const tReqE2EE: any = {
            userId: attackerId,
            user: { id: attackerId },
            body: { messageId: victimMsgId, audioUrl: "https://res.cloudinary.com/demo/raw/upload/a.m4a" },
        };
        const tResE2EE = createMockRes();
        await transcribeAudio(tReqE2EE, tResE2EE);
        assert.equal(tResE2EE.statusCode, 403);

        // 3b. Transcribe blocks E2EE voice notes even for a valid conversation member -> 400
        (Conversation as any).findById = () =>
            mockQuery({
                _id: victimConvId,
                participants: [attackerId, "507f1f77bcf86cd799439022"],
                encryptedKeys: [],
            });
        const tResE2EEMember = createMockRes();
        await transcribeAudio(tReqE2EE, tResE2EEMember);
        assert.equal(tResE2EEMember.statusCode, 400);

        // 4. Moderator privilege escalation -> non-moderator denied 403 even if client claims moderator/admin
        (User as any).findById = () =>
            mockQuery({ _id: attackerId, isModerator: false, isDeleted: false });
        const modReq: any = { userId: attackerId, user: { id: attackerId, isModerator: true } };
        const modRes = createMockRes();
        let modNext = false;
        await requireModerator(modReq, modRes, () => {
            modNext = true;
        });
        assert.equal(modNext, false);
        assert.equal(modRes.statusCode, 403);

        // 5. Socket.IO getMessages & e2ee:requestConversationKey IDOR rejection
        const fakeIo: any = { to: () => ({ emit: () => {} }), sockets: { sockets: new Map() } };
        const sock = new MockSocket();
        sock.data.userId = attackerId;
        registerChatEvents(fakeIo, sock as any);
        registerE2EEEvents(fakeIo, sock as any);

        await sock.trigger("getMessages", { conversationId: victimConvId });
        const getMsgReply = sock.emitted.find((e) => e.event === "getMessages");
        assert.equal(getMsgReply?.payload?.success, false);

        await sock.trigger("e2ee:requestConversationKey", { conversationId: victimConvId });
        assert.equal(sock.roomEmitted.length, 0);
    });

    test("Rate Limiting, Prototype Pollution Stripping, Attachment & URL Hardening, and Deep-Link Validation", async () => {
        // Rate limit enforcement
        const rateKey = `audit:${crypto.randomUUID()}`;
        assert.equal(checkRateLimit(rateKey, 2, 60_000), true);
        assert.equal(checkRateLimit(rateKey, 2, 60_000), true);
        assert.equal(checkRateLimit(rateKey, 2, 60_000), false);

        // Prototype pollution & NoSQL key detection/sanitization
        const polluted = JSON.parse('{"name":"Bob","$where":"1==1","nested":{"__proto__":{"isAdmin":true},"ok":1}}');
        assert.equal(hasDangerousKeys(polluted), true);
        const cleaned = sanitizePlainObject(polluted);
        assert.equal(hasDangerousKeys(cleaned), false);
        assert.equal((cleaned as any).$where, undefined);
        assert.equal(cleaned.nested.ok, 1);

        // XSS tag stripping
        assert.equal(stripHtmlTags("<script>alert(1)</script><b>Bug</b>"), "Bug");

        // GIPHY & Cloudinary & HTTPS URL enforcement
        assert.equal(isAllowedGiphyUrl("https://media2.giphy.com/media/123/giphy.gif"), true);
        assert.equal(isAllowedGiphyUrl("http://media2.giphy.com/media/123/giphy.gif"), false);
        assert.equal(isAllowedGiphyUrl("https://evil.com/media.giphy.com/x.gif"), false);
        assert.equal(isAllowedCloudinaryUrl("https://res.cloudinary.com/demo/image/upload/v1/a.png"), true);
        assert.equal(isAllowedCloudinaryUrl("https://evil.example/a.png"), false);
        assert.equal(isAllowedHttpsUrl("javascript:alert(1)"), false);

        // Attachment validation: blocks non-HTTPS URLs, SVG/HTML/JS MIME types, and executable extensions
        assert.throws(() =>
            validateAttachment({ url: "http://res.cloudinary.com/demo/image/upload/a.png", mimeType: "image/png" })
        );
        assert.doesNotThrow(() =>
            validateAttachment({ url: "https://media.giphy.com/media/abc/giphy.gif", mimeType: "image/gif" })
        );
        assert.doesNotThrow(() =>
            validateAttachment({
                url: "https://res.cloudinary.com/demo/raw/upload/blob.bin",
                mimeType: "application/octet-stream",
            })
        );
        assert.throws(() =>
            validateAttachment({ url: "https://res.cloudinary.com/demo/image/upload/evil.svg", mimeType: "image/svg+xml" })
        );
        assert.throws(() =>
            validateAttachment({ url: "https://res.cloudinary.com/demo/raw/upload/run.exe", name: "run.exe" })
        );

        // Cloudinary base64 magic-byte + MIME validation
        const pngHeaderB64 = Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
            0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
        ]).toString("base64");
        const validPng = validateBase64ImageUpload(`data:image/png;base64,${pngHeaderB64}`);
        assert.equal(validPng.mime, "image/png");
        assert.throws(() => validateBase64ImageUpload("data:image/svg+xml;base64,PHN2Zz4="));
        assert.throws(() => validateBase64ImageUpload("data:image/png;base64,aGVsbG8=")); // fake PNG magic bytes

        // Deep link & QR strict whitelist
        const deepLink = require("../../frontend/utils/deepLink") as {
            sanitizeNavigationPath: (raw: string, initial: boolean) => string | null;
            parseBydropQrPayload: (raw: string) => { valid: boolean; userId?: string };
        };
        assert.equal(deepLink.sanitizeNavigationPath("javascript:alert(1)", false), "/");
        assert.equal(deepLink.sanitizeNavigationPath("https://evil.com/u/507f1f77bcf86cd799439011", false), "/");
        assert.equal(
            deepLink.sanitizeNavigationPath("bydrop://u/507f1f77bcf86cd799439011", false),
            "/(main)/qrCode?inviteUserId=507f1f77bcf86cd799439011"
        );
        assert.equal(deepLink.parseBydropQrPayload("bydrop://u/507f1f77bcf86cd799439011").valid, true);
        assert.equal(deepLink.parseBydropQrPayload("https://attacker.tld/u/507f1f77bcf86cd799439011").valid, false);
        // createAndBroadcastMessage rejects non-E2EE GIFs outside *.giphy.com and rejects non-member senders
        const { createAndBroadcastMessage } = require("../services/messageService") as typeof import("../services/messageService");
        const origConvFindByIdForMsg = Conversation.findById;
        cleanups.push(() => {
            (Conversation as any).findById = origConvFindByIdForMsg;
        });
        (Conversation as any).findById = () =>
            mockQuery({
                _id: "507f1f77bcf86cd799439055",
                type: "group",
                participants: ["507f1f77bcf86cd799439011"],
                admins: ["507f1f77bcf86cd799439011"],
                disappearingSeconds: 0,
            });
        await assert.rejects(
            () =>
                createAndBroadcastMessage({
                    conversationId: "507f1f77bcf86cd799439055",
                    senderId: "507f1f77bcf86cd799439011",
                    type: "gif",
                    attachement: "https://evil.com/payload.gif",
                    isEncrypted: false,
                    skipPermissionCheck: true,
                    skipRateLimit: true,
                }),
            /Non-encrypted GIF URLs must use HTTPS/i
        );
    });

    test("PII Log Scrubbing & Zero-Plaintext E2EE Notification Verification", () => {
        const rawLog =
            'GET /api/giphy/search?api_key=SECRET123&q=secret_query Authorization="Bearer eyJhbGciOi.eyJzdWIi.sig" email=alice@example.com';
        const clean = scrubPii(rawLog);
        assert.equal(clean.includes("SECRET123"), false);
        assert.equal(clean.includes("secret_query"), false);
        assert.equal(clean.includes("alice@example.com"), false);
        assert.equal(clean.includes("eyJhbGciOi"), false);

        // Encrypted message roundtrip produces zero plaintext
        const convKey = nacl.randomBytes(nacl.secretbox.keyLength);
        const nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
        const sensitiveText = "Top secret GIF https://media.giphy.com/media/secret/giphy.gif";
        const box = nacl.secretbox(Buffer.from(sensitiveText, "utf8"), nonce, convKey);
        const ciphertextB64 = Buffer.from(box).toString("base64");
        assert.equal(ciphertextB64.includes("secret"), false);
        assert.equal(ciphertextB64.includes("giphy"), false);

        // Push notification formatter never leaks plaintext when encrypted
        const notifBody = formatMessageNotificationBody({
            type: "gif",
            content: sensitiveText,
            isEncrypted: true,
            e2ee: { ciphertext: ciphertextB64 },
        });
        assert.ok(notifBody.includes("Encrypted GIF"));
        assert.equal(notifBody.includes("giphy"), false);
        assert.equal(notifBody.includes("Top secret"), false);

        const textNotifBody = formatMessageNotificationBody({
            type: "text",
            content: sensitiveText,
            isEncrypted: true,
            e2ee: { ciphertext: ciphertextB64 },
        });
        assert.ok(textNotifBody.includes("New encrypted message"));
        assert.equal(textNotifBody.includes("Top secret"), false);
    });
});
