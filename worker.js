// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.5.2
// PART 1 OF 4
// CORE + SECURITY + DATABASE
// ADDITIVE DATABASE MIGRATIONS
// =====================================================

const APP_VERSION = "3.5.2";
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const URUMURI_AI_PROFILE = `
URUMURI AI OFFICIAL PROFILE

Founder & Creator:
Jean Damascène Iryoyavuze.

Origin:
URUMURI AI originates from Rwanda.

History:
URUMURI AI is a technology project founded and developed
by Jean Damascène Iryoyavuze. It has a 15-year development
history, including 3 years of testing before its market launch.

Mission and Vision:
URUMURI AI aims to use Artificial Intelligence to promote
knowledge, education, business, and healthcare.

It aims to make useful knowledge and answers accessible
to people worldwide, regardless of their country or language.

Founder's Message:
URUMURI AI was created with the vision of making AI a useful
tool that helps people learn, innovate, develop their businesses,
and find helpful answers in everyday life.

Founder:
Jean Damascène Iryoyavuze
Founder & Creator of URUMURI AI.
`;


const APP_ORIGIN =
  "https://iryoyavuzejeandamascene-rgb.github.io";

const ALLOWED_ORIGIN = APP_ORIGIN;

// =====================================================
// 1. CORS
// =====================================================

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, X-Admin-Password",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

// =====================================================
// 2. JSON RESPONSE
// =====================================================

function json(data, status = 200, request = null) {
  const origin = request
    ? request.headers.get("Origin")
    : ALLOWED_ORIGIN;

  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

// =====================================================
// 3. TEXT CLEANING
// =====================================================

function cleanText(value, maxLength = 1000) {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim()
    .slice(0, maxLength);
}

// =====================================================
// 4. REQUEST JSON
// =====================================================

async function readJson(request) {
  try {
    const contentType =
      request.headers.get("Content-Type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return null;
    }

    const text = await request.text();

    if (!text || text.length > 100000) {
      return null;
    }

    const data = JSON.parse(text);

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      return null;
    }

    return data;

  } catch (error) {
    console.error("JSON READ ERROR:", error.message);
    return null;
  }
}

// =====================================================
// 5. DATABASE CONNECTION
// =====================================================

function getDB(env) {
  const db = env.URUMURI_DB || env.DB;

  if (!db) {
    throw new Error(
      "Cloudflare D1 binding URUMURI_DB is missing."
    );
  }

  return db;
}

// =====================================================
// 6. REFERENCE GENERATOR
// =====================================================

function makeReference(prefix = "UR-") {
  const random = crypto.randomUUID()
    .replace(/-/g, "")
    .slice(0, 12)
    .toUpperCase();

  return prefix + Date.now() + "-" + random;
}

// =====================================================
// 7. MONEY VALIDATION
// =====================================================

function validAmount(value) {
  const amount = Number(value);

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 1000000000
  ) {
    return null;
  }

  return Math.round(amount * 100) / 100;
}

function normalizeCurrency(value) {
  const currency = cleanText(value, 10).toUpperCase();

  const allowed = ["RWF", "USD"];

  return allowed.includes(currency)
    ? currency
    : null;
}

// =====================================================
// 8. DATABASE INITIALIZATION
// ADDITIVE ONLY - NO TABLE DELETION
// =====================================================

async function ensureDatabaseReady(db) {

  const statements = [

    `CREATE TABLE IF NOT EXISTS usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT,
      category TEXT,
      question TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE TABLE IF NOT EXISTS daily_stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stat_date TEXT UNIQUE,
      total_requests INTEGER DEFAULT 0
    )`,

    `CREATE TABLE IF NOT EXISTS advertisers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      name TEXT,
      owner_name TEXT,
      business TEXT,
      business_name TEXT,
      contact TEXT,
      phone TEXT,
      email TEXT,
      country TEXT,
      currency TEXT,
      advert_type TEXT,
      duration_days INTEGER,
      days INTEGER,
      duration TEXT,
      message TEXT,
      price REAL,
      amount REAL,
      payment_method TEXT,
      language TEXT,
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS bonoma_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      user_name TEXT,
      name TEXT,
      contact TEXT,
      requested_content TEXT,
      description TEXT,
      currency TEXT,
      price REAL,
      amount REAL,
      payment_method TEXT,
      language TEXT,
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS sponsors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      organization TEXT,
      name TEXT,
      contact_name TEXT,
      owner_name TEXT,
      contact TEXT,
      phone TEXT,
      email TEXT,
      description TEXT,
      currency TEXT,
      amount REAL,
      payment_method TEXT,
      language TEXT,
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS treasury_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      source_type TEXT,
      source_reference TEXT,
      transaction_type TEXT,
      description TEXT,
      currency TEXT,
      amount REAL,
      status TEXT DEFAULT 'CONFIRMED',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE TABLE IF NOT EXISTS withdrawal_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      method TEXT,
      account_name TEXT,
      account_number TEXT,
      currency TEXT,
      amount REAL,
      status TEXT DEFAULT 'PENDING',
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`,

    `CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT,
      details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,

    `CREATE TABLE IF NOT EXISTS app_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      service_key TEXT UNIQUE,
      category TEXT,
      name_rw TEXT,
      name_en TEXT,
      name_fr TEXT,
      name_sw TEXT,
      name_ar TEXT,
      description_rw TEXT,
      description_en TEXT,
      description_fr TEXT,
      description_sw TEXT,
      description_ar TEXT,
      price REAL DEFAULT 0,
      currency TEXT DEFAULT 'RWF',
      enabled INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`

  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  // ===================================================
  // ADDITIVE COLUMN MIGRATIONS
  // EXISTING RECORDS ARE PRESERVED
  // ===================================================

  const additions = {

    usage_logs: [
      ["reference", "TEXT"],
      ["category", "TEXT"],
      ["question", "TEXT"],
      ["created_at", "TEXT"]
    ],

    daily_stats: [
      ["stat_date", "TEXT"],
      ["total_requests", "INTEGER DEFAULT 0"]
    ],

    advertisers: [
      ["reference", "TEXT"],
      ["name", "TEXT"],
      ["owner_name", "TEXT"],
      ["business", "TEXT"],
      ["business_name", "TEXT"],
      ["contact", "TEXT"],
      ["phone", "TEXT"],
      ["email", "TEXT"],
      ["country", "TEXT"],
      ["currency", "TEXT"],
      ["advert_type", "TEXT"],
      ["duration_days", "INTEGER"],
      ["days", "INTEGER"],
      ["duration", "TEXT"],
      ["message", "TEXT"],
      ["price", "REAL"],
      ["amount", "REAL"],
      ["payment_method", "TEXT"],
      ["language", "TEXT"],
      ["status", "TEXT DEFAULT 'PENDING'"],
      ["payment_status", "TEXT DEFAULT 'PENDING'"],
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"]
    ],

    bonoma_requests: [
      ["reference", "TEXT"],
      ["user_name", "TEXT"],
      ["name", "TEXT"],
      ["contact", "TEXT"],
      ["requested_content", "TEXT"],
      ["description", "TEXT"],
      ["currency", "TEXT"],
      ["price", "REAL"],
      ["amount", "REAL"],
      ["payment_method", "TEXT"],
      ["language", "TEXT"],
      ["status", "TEXT DEFAULT 'PENDING'"],
      ["payment_status", "TEXT DEFAULT 'PENDING'"],
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"]
    ],

    sponsors: [
      ["reference", "TEXT"],
      ["organization", "TEXT"],
      ["name", "TEXT"],
      ["contact_name", "TEXT"],
      ["owner_name", "TEXT"],
      ["contact", "TEXT"],
      ["phone", "TEXT"],
      ["email", "TEXT"],
      ["description", "TEXT"],
      ["currency", "TEXT"],
      ["amount", "REAL"],
      ["payment_method", "TEXT"],
      ["language", "TEXT"],
      ["status", "TEXT DEFAULT 'PENDING'"],
      ["payment_status", "TEXT DEFAULT 'PENDING'"],
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"]
    ],

    treasury_transactions: [
      ["reference", "TEXT"],
      ["source_type", "TEXT"],
      ["source_reference", "TEXT"],
      ["transaction_type", "TEXT"],
      ["description", "TEXT"],
      ["currency", "TEXT"],
      ["amount", "REAL"],
      ["status", "TEXT DEFAULT 'CONFIRMED'"],
      ["created_at", "TEXT"]
    ],

    withdrawal_requests: [
      ["reference", "TEXT"],
      ["method", "TEXT"],
      ["account_name", "TEXT"],
      ["account_number", "TEXT"],
      ["currency", "TEXT"],
      ["amount", "REAL"],
      ["status", "TEXT DEFAULT 'PENDING'"],
      ["notes", "TEXT"],
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"]
    ],

    audit_logs: [
      ["action", "TEXT"],
      ["details", "TEXT"],
      ["created_at", "TEXT"]
    ],

    app_services: [
      ["service_key", "TEXT"],
      ["category", "TEXT"],
      ["name_rw", "TEXT"],
      ["name_en", "TEXT"],
      ["name_fr", "TEXT"],
      ["name_sw", "TEXT"],
      ["name_ar", "TEXT"],
      ["description_rw", "TEXT"],
      ["description_en", "TEXT"],
      ["description_fr", "TEXT"],
      ["description_sw", "TEXT"],
      ["description_ar", "TEXT"],
      ["price", "REAL DEFAULT 0"],
      ["currency", "TEXT DEFAULT 'RWF'"],
      ["enabled", "INTEGER DEFAULT 1"],
      ["created_at", "TEXT"],
      ["updated_at", "TEXT"]
    ]

  };

  // ===================================================
  // CHECK COLUMNS BEFORE ALTER TABLE
  // ===================================================

  for (const [table, columns] of Object.entries(additions)) {

    const existingResult = await db
      .prepare(`PRAGMA table_info("${table}")`)
      .all();

    const existingColumns = new Set(
      (existingResult.results || []).map(
        column => column.name
      )
    );

    for (const [column, definition] of columns) {

      if (existingColumns.has(column)) {
        continue;
      }

      try {

        await db.prepare(
          `ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`
        ).run();

        existingColumns.add(column);

        console.log(
          "DATABASE MIGRATION ADDED:",
          table,
          column
        );

      } catch (error) {

        console.error(
          "DATABASE MIGRATION ERROR:",
          table,
          column,
          error.message
        );

        throw error;
      }
    }
  }

  // ===================================================
  // INDEXES
  // NON-UNIQUE INDEXES PRESERVE LEGACY DUPLICATES
  // ===================================================

  const indexes = [

    `CREATE INDEX IF NOT EXISTS
      idx_advertisers_reference
      ON advertisers(reference)`,

    `CREATE INDEX IF NOT EXISTS
      idx_bonoma_reference
      ON bonoma_requests(reference)`,

    `CREATE INDEX IF NOT EXISTS
      idx_sponsors_reference
      ON sponsors(reference)`,

    `CREATE INDEX IF NOT EXISTS
      idx_treasury_reference
      ON treasury_transactions(reference)`,

    `CREATE INDEX IF NOT EXISTS
      idx_withdrawal_reference
      ON withdrawal_requests(reference)`,

    `CREATE INDEX IF NOT EXISTS
      idx_services_key
      ON app_services(service_key)`,

    `CREATE INDEX IF NOT EXISTS
      idx_services_enabled
      ON app_services(enabled)`,

    `CREATE INDEX IF NOT EXISTS
      idx_treasury_currency
      ON treasury_transactions(currency, status)`,

    `CREATE INDEX IF NOT EXISTS
      idx_withdrawal_status
      ON withdrawal_requests(status, currency)`

  ];

  for (const sql of indexes) {
    await db.prepare(sql).run();
  }

  console.log(
    "URUMURI AI DATABASE READY:",
    APP_VERSION
  );
}

// =====================================================
// 9. COMPATIBLE DATABASE INSERT
// =====================================================

async function insertCompatible(db, table, values) {

  const allowedTables = [
    "usage_logs",
    "advertisers",
    "bonoma_requests",
    "sponsors",
    "treasury_transactions",
    "withdrawal_requests",
    "audit_logs",
    "app_services"
  ];

  if (!allowedTables.includes(table)) {
    throw new Error("Invalid database table.");
  }

  const columns = Object.keys(values);

  if (
    columns.length === 0 ||
    columns.some(column =>
      !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(column)
    )
  ) {
    throw new Error("Invalid database columns.");
  }

  const placeholders = columns.map(() => "?").join(", ");

  const sql = `
    INSERT INTO "${table}"
    (${columns.map(column => `"${column}"`).join(", ")})
    VALUES (${placeholders})
  `;

  return db.prepare(sql)
    .bind(...columns.map(column => values[column]))
    .run();
}

// =====================================================
// 10. ADMIN PASSWORD
// KEEP EXISTING ADMIN_PASSWORD SECRET
// =====================================================

async function sha256(value) {

  const data = new TextEncoder().encode(value);

  const hash = await crypto.subtle.digest(
    "SHA-256",
    data
  );

  return Array.from(new Uint8Array(hash))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function requireAdmin(request, env) {

  const configuredPassword = env.ADMIN_PASSWORD;

  if (!configuredPassword) {
    return false;
  }

  const headerPassword =
    request.headers.get("X-Admin-Password");

  const authorization =
    request.headers.get("Authorization") || "";

  const bearerPassword =
    authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

  let bodyPassword = "";

  try {
    const cloned = request.clone();
    const body = await cloned.json();

    bodyPassword = cleanText(
      body.adminPassword,
      300
    );

  } catch {
    bodyPassword = "";
  }

  const suppliedPassword =
    headerPassword ||
    bearerPassword ||
    bodyPassword;

  if (!suppliedPassword) {
    return false;
  }

  const expectedHash = await sha256(
    String(configuredPassword)
  );

  const suppliedHash = await sha256(
    String(suppliedPassword)
  );

  return expectedHash === suppliedHash;
}

// =====================================================
// 11. ADMIN AUDIT LOG
// =====================================================

async function writeAuditLog(db, action, details = "") {

  await insertCompatible(db, "audit_logs", {

    action: cleanText(action, 120),

    details: cleanText(details, 2000),

    created_at: new Date().toISOString()

  });
}

// =====================================================
// END OF PART 1 OF 4
// =====================================================// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.5.2
// PART 2A OF 4
// LANGUAGES + CATEGORIES + PAYMENT + GEMINI CHAT
// =====================================================

// =====================================================
// 12. CATEGORY NORMALIZATION
// =====================================================

function normalizeCategory(value) {
  const category = cleanText(value, 40).toUpperCase();

  if (
    category === "EDUCATION" ||
    category === "UBUREZI"
  ) {
    return "EDUCATION";
  }

  if (category === "UBUCURUZI") {
    return "UBUCURUZI";
  }

  if (category === "UBUVUZI") {
    return "UBUVUZI";
  }

  return "EDUCATION";
}

// =====================================================
// 13. LANGUAGE NORMALIZATION
// =====================================================

function normalizeLanguage(value) {
  const language = cleanText(value, 30).toLowerCase();

  const allowedLanguages = {
    "rw": "Kinyarwanda",
    "rw-rw": "Kinyarwanda",
    "kinyarwanda": "Kinyarwanda",

    "en": "English",
    "en-us": "English",
    "en-gb": "English",
    "english": "English",

    "fr": "French",
    "fr-fr": "French",
    "français": "French",
    "french": "French",

    "sw": "Kiswahili",
    "sw-ke": "Kiswahili",
    "sw-tz": "Kiswahili",
    "kiswahili": "Kiswahili",
    "swahili": "Kiswahili",

    "ar": "Arabic",
    "ar-sa": "Arabic",
    "arabic": "Arabic",
    "العربية": "Arabic"
  };

  return allowedLanguages[language] || "Kinyarwanda";
}

// =====================================================
// 14. LANGUAGE CODE
// =====================================================

function getLanguageCode(value) {
  const language = normalizeLanguage(value);

  const codes = {
    "Kinyarwanda": "rw",
    "English": "en",
    "French": "fr",
    "Kiswahili": "sw",
    "Arabic": "ar"
  };

  return codes[language] || "rw";
}

// =====================================================
// 15. PAYMENT METHOD NORMALIZATION
// =====================================================

function normalizePaymentMethod(value) {
  const method = cleanText(value, 40).toUpperCase();

  const allowed = [
    "MTN_MOMO",
    "AIRTEL_MONEY"
  ];

  return allowed.includes(method)
    ? method
    : null;
}

// =====================================================
// 16. PRIVATE PAYMENT DETAILS
// CLOUDFLARE SECRETS ONLY
// NEVER RETURN THESE VALUES TO PUBLIC USERS
// =====================================================

function getPrivatePaymentDetails(env, method) {
  const safeMethod = normalizePaymentMethod(method);

  if (!safeMethod) {
    return null;
  }

  if (safeMethod === "MTN_MOMO") {
    return cleanText(env.MTN_MOMO_NUMBER, 40) || null;
  }

  if (safeMethod === "AIRTEL_MONEY") {
    return cleanText(env.AIRTEL_MONEY_NUMBER, 40) || null;
  }

  return null;
}

// IMPORTANT:
// This function is reserved for a protected Admin endpoint.
// Never call it from public registration or public payment APIs.

// =====================================================
// 17. TRANSLATED PAYMENT INSTRUCTIONS
// PAYMENT NUMBERS NEVER RETURNED PUBLICLY
// =====================================================

function getPaymentInstructions(
  language,
  method,
  reference,
  amount,
  currency
) {
  const lang = normalizeLanguage(language);
  const safeMethod = normalizePaymentMethod(method);

  const methodNames = {
    MTN_MOMO: {
      Kinyarwanda: "MTN MoMo",
      English: "MTN Mobile Money",
      French: "MTN Mobile Money",
      Kiswahili: "MTN Mobile Money",
      Arabic: "MTN موبايل موني"
    },

    AIRTEL_MONEY: {
      Kinyarwanda: "Airtel Money",
      English: "Airtel Money",
      French: "Airtel Money",
      Kiswahili: "Airtel Money",
      Arabic: "Airtel Money"
    }
  };

  const methodName = safeMethod
    ? methodNames[safeMethod][lang]
    : "";

  const amountText = `${amount} ${currency}`;

  const messages = {
    Kinyarwanda: {
      title: "Amabwiriza yo kwishyura",
      method: "Uburyo wahisemo",
      amount: "Amafaranga asabwa",
      reference: "Reference yo kwishyuriraho",
      instruction: "Koresha uburyo wahisemo bwo kwishyura, hanyuma ukurikize amabwiriza y'ubwishyu uzahabwa n'ubuyobozi bwa Urumuri AI.",
      warning: "Ntukohereze amafaranga utarabona amakuru yemewe yo kwishyura. Nyuma yo kwishyura, ubwishyu bugomba kugenzurwa na Admin.",
      status: "Ubwishyu burategereje kugenzurwa."
    },

    English: {
      title: "Payment instructions",
      method: "Selected payment method",
      amount: "Amount due",
      reference: "Payment reference",
      instruction: "Use your selected payment method and follow the official payment details provided by Urumuri AI administration.",
      warning: "Do not send money until you receive verified payment details. Your payment must be checked by an administrator.",
      status: "Payment is awaiting verification."
    },

    French: {
      title: "Instructions de paiement",
      method: "Méthode choisie",
      amount: "Montant à payer",
      reference: "Référence de paiement",
      instruction: "Utilisez la méthode choisie et suivez les informations officielles de paiement fournies par l'administration de Urumuri AI.",
      warning: "N'envoyez pas d'argent avant d'avoir reçu les informations officielles. Votre paiement doit être vérifié par un administrateur.",
      status: "Le paiement est en attente de vérification."
    },

    Kiswahili: {
      title: "Maelekezo ya malipo",
      method: "Njia uliyochagua",
      amount: "Kiasi cha kulipa",
      reference: "Nambari ya kumbukumbu",
      instruction: "Tumia njia uliyochagua na ufuate maelekezo rasmi ya malipo utakayopewa na usimamizi wa Urumuri AI.",
      warning: "Usitume pesa kabla ya kupata taarifa rasmi za malipo. Malipo yako lazima yahakikiwe na msimamizi.",
      status: "Malipo yanasubiri kuhakikiwa."
    },

    Arabic: {
      title: "تعليمات الدفع",
      method: "طريقة الدفع المختارة",
      amount: "المبلغ المطلوب",
      reference: "مرجع الدفع",
      instruction: "استخدم طريقة الدفع التي اخترتها واتبع تفاصيل الدفع الرسمية التي تقدمها إدارة Urumuri AI.",
      warning: "لا ترسل الأموال قبل الحصول على معلومات الدفع الرسمية. يجب على المسؤول التحقق من عملية الدفع.",
      status: "الدفع في انتظار التحقق."
    }
  };

  const text = messages[lang] || messages.Kinyarwanda;

  return {
    language: lang,
    languageCode: getLanguageCode(lang),
    direction: lang === "Arabic" ? "rtl" : "ltr",
    title: text.title,
    methodLabel: text.method,
    methodName,
    amountLabel: text.amount,
    amount: amountText,
    referenceLabel: text.reference,
    reference,
    instruction: text.instruction,
    warning: text.warning,
    status: text.status
  };
}

// =====================================================
// 18. RECORD USAGE
// =====================================================

async function recordUsage(db, category, question = "") {
  const safeCategory = normalizeCategory(category);
  const safeQuestion = cleanText(question, 2000);
  const reference = makeReference("USE-");

  await insertCompatible(db, "usage_logs", {
    reference,
    category: safeCategory,
    question: safeQuestion,
    created_at: new Date().toISOString()
  });

  await db.prepare(`
    INSERT INTO daily_stats (stat_date, total_requests)
    VALUES (date('now'), 1)
    ON CONFLICT(stat_date)
    DO UPDATE SET
      total_requests = daily_stats.total_requests + 1
  `).run();

  return reference;
  OFFICIAL URUMURI AI PROFILE:
${URUMURI_AI_PROFILE}

PROFILE USAGE RULES:
- When asked about URUMURI AI, its founder, origin, history, mission or vision, use the official profile above.
- Identify Jean Damascène Iryoyavuze as the Founder & Creator.
- State that URUMURI AI originates from Rwanda.
- Explain its 15-year development history, including 3 years of testing.
- Present the founder's message accurately without inventing quotations.
- Always explain this information in the user's selected language.
- Do not confuse the founder of URUMURI AI with other people.
}

// =====================================================
// 19. GEMINI AI CHAT
// =====================================================

async function askGemini(
  env,
  question,
  category,
  language
) {
  const apiKey = env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const safeQuestion = cleanText(question, 8000);

  if (!safeQuestion) {
    throw new Error("Question is empty.");
  }

  const safeCategory = normalizeCategory(category);
  const safeLanguage = normalizeLanguage(language);

  
  const systemInstruction = `
You are Urumuri AI, a helpful multilingual assistant.

Your purpose is to provide useful, clear, constructive and safe answers.
OFFICIAL URUMURI AI PROFILE:
${URUMURI_AI_PROFILE}

PROFILE USAGE RULES:
- When asked about URUMURI AI, its founder, origin, history, mission or vision, use the official profile above.
- Identify Jean Damascène Iryoyavuze as the Founder & Creator.
- State that URUMURI AI originates from Rwanda.
- Explain its 15-year development history, including 3 years of testing.
- Present the founder's message accurately without inventing quotations.
- Always explain this information in the user's selected language.
- Do not confuse the founder of URUMURI AI with other people.

ONLY THREE OFFICIAL CATEGORIES:
1. EDUCATION: education, learning and knowledge.
2. UBUCURUZI: business, entrepreneurship and development.
3. UBUVUZI: general health information.

Current category: ${safeCategory}

REQUIRED RESPONSE LANGUAGE: ${safeLanguage}

LANGUAGE RULES:
- Always answer in the selected language.
- Do not switch languages unless the user requests it.
- Kinyarwanda: answer in Kinyarwanda.
- English: answer in English.
- French: answer in French.
- Kiswahili: answer in Kiswahili.
- Arabic: answer in Arabic using Arabic script and natural right-to-left text.
- Do not mix languages unnecessarily.

RESPONSE FORMATTING:
- Write clean, professional and easy-to-read answers.
- Avoid excessive asterisks (*) and decorative symbols.
- Do not use repeated stars for headings or emphasis.
- Prefer simple headings and short paragraphs.
- Use numbered lists when explaining steps.
- Use bullet points only when they improve readability.
- Avoid unnecessary emojis and decorative characters.
- Use bold formatting sparingly and only when useful.
- Do not add stars or symbols at the beginning or end of every paragraph.
- Keep answers organized, natural and readable on mobile phones.
- Do not sacrifice important information just to make answers shorter.

SAFETY:
- Never invent facts.
- Health information is general information, not a medical diagnosis.
- Encourage professional medical help when appropriate.
- Do not provide dangerous instructions.
- Be respectful and helpful.
`;
  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(GEMINI_MODEL) +
    ":generateContent?key=" +
    encodeURIComponent(apiKey);

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemInstruction }]
      },
      contents: [
        {
          role: "user",
          parts: [{ text: safeQuestion }]
        }
      ],
      generationConfig: {
        maxOutputTokens: 2048
      }
    })
  });

  const responseText = await response.text();

  let result = null;

  try {
    result = responseText
      ? JSON.parse(responseText)
      : null;
  } catch {
    throw new Error("Gemini returned invalid JSON.");
  }

  if (!response.ok) {
    console.error(
      "GEMINI API ERROR:",
      response.status,
      result?.error?.message || "Unknown error."
    );

    throw new Error(
      result?.error?.message ||
      `Gemini API failed with status ${response.status}.`
    );
  }

  const answer =
    result?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

  if (!answer) {
    throw new Error("Gemini returned an empty response.");
  }

  return answer;
}

// =====================================================
// 20. PUBLIC AI CHAT HANDLER
// =====================================================

async function handleAIChat(request, env) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const question = cleanText(
    body.question || body.message || body.prompt,
    8000
  );

  const category = normalizeCategory(body.category);
  const language = normalizeLanguage(body.language);

  if (!question) {
    return json({
      success: false,
      error: "Please enter your question."
    }, 400, request);
  }

  try {
    const answer = await askGemini(
      env,
      question,
      category,
      language
    );

    // Logging failure must never break a successful AI reply.
    try {
      const db = getDB(env);

      await ensureDatabaseReady(db);

      await recordUsage(
        db,
        category,
        question
      );

    } catch (loggingError) {
      console.error(
        "USAGE LOGGING ERROR:",
        loggingError.message
      );
    }

    return json({
      success: true,
      answer,
      reply: answer,
      response: answer,
      text: answer,
      category,
      language,
      languageCode: getLanguageCode(language),
      direction: language === "Arabic" ? "rtl" : "ltr",
      model: GEMINI_MODEL,
      appVersion: APP_VERSION
    }, 200, request);

  } catch (error) {
    console.error(
      "AI CHAT ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Urumuri AI could not answer right now. Please try again later."
    }, 502, request);
  }
}

// =====================================================
// END OF PART 2A
// =====================================================
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.5.2
// PART 2B OF 4
// ADVERTISING + BONOMA + SPONSORS
// =====================================================

// =====================================================
// 21. ADVERTISING PRICES
// =====================================================

const ADVERTISING_PRICES = {
  RWANDA: {
    currency: "RWF",
    daily: 500,
    weekly: 3000,
    monthly: 12000
  },

  INTERNATIONAL: {
    currency: "USD",
    daily: 5,
    weekly: 30,
    monthly: 120
  }
};

function getAdvertisingPrice(country, duration) {
  const safeCountry = cleanText(country, 60).toUpperCase();

  const safeDuration = cleanText(
    duration,
    30
  ).toLowerCase();

  const isRwanda =
    safeCountry === "RWANDA" ||
    safeCountry === "RW";

  const priceGroup = isRwanda
    ? ADVERTISING_PRICES.RWANDA
    : ADVERTISING_PRICES.INTERNATIONAL;

  if (
    !["daily", "weekly", "monthly"].includes(safeDuration)
  ) {
    return null;
  }

  return {
    currency: priceGroup.currency,
    amount: priceGroup[safeDuration],
    duration: safeDuration
  };
}

// =====================================================
// 22. ADVERTISING REGISTRATION
// PUBLIC REGISTRATION - PENDING ONLY
// =====================================================

async function registerAdvertiser(request, env) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const ownerName = cleanText(
    body.name || body.owner_name,
    120
  );

  const phone = cleanText(
    body.phone || body.contact,
    40
  );

  const email = cleanText(
    body.email,
    150
  );

  const business = cleanText(
    body.business || body.business_name,
    160
  );

  const country = cleanText(
    body.country,
    60
  );

  const duration = cleanText(
    body.duration,
    30
  ).toLowerCase();

  const message = cleanText(
    body.message || body.description || business,
    1000
  );

  const language = normalizeLanguage(
    body.language
  );

  const paymentMethod = normalizePaymentMethod(
    body.paymentMethod || body.payment_method
  );

  if (
    !ownerName ||
    !phone ||
    !business ||
    !country ||
    !paymentMethod
  ) {
    return json({
      success: false,
      error: "Name, phone, business, country and payment method are required."
    }, 400, request);
  }

  const pricing = getAdvertisingPrice(
    country,
    duration
  );

  if (!pricing) {
    return json({
      success: false,
      error: "Invalid advertising duration."
    }, 400, request);
  }

  const durationDays = {
    daily: 1,
    weekly: 7,
    monthly: 30
  }[duration];

  const reference = makeReference("AD-");

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    await insertCompatible(db, "advertisers", {
      name: ownerName,
      contact: phone,
      country,
      duration,
      message,
      price: pricing.amount,
      currency: pricing.currency,

      reference,
      owner_name: ownerName,
      business,
      business_name: business,
      phone,
      email,
      advert_type: duration,
      duration_days: durationDays,
      days: durationDays,
      amount: pricing.amount,
      payment_method: paymentMethod,
      language,
      status: "PENDING",
      payment_status: "PENDING",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    const paymentInstructions = getPaymentInstructions(
      language,
      paymentMethod,
      reference,
      pricing.amount,
      pricing.currency
    );

    return json({
      success: true,
      message: paymentInstructions.status,
      reference,
      amount: pricing.amount,
      currency: pricing.currency,
      duration,
      paymentMethod,
      language,
      direction: paymentInstructions.direction,
      paymentInstructions,
      status: "PENDING",
      paymentStatus: "PENDING"
    }, 200, request);

  } catch (error) {
    console.error(
      "ADVERTISER REGISTRATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Advertising registration failed."
    }, 500, request);
  }
}

// =====================================================
// 23. BONOMA / PREMIUM ACCESS
// FIXED PRICE: 200 RWF
// =====================================================

const BONOMA_PRICE = 200;
const BONOMA_CURRENCY = "RWF";

async function createBonomaRequest(request, env) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const name = cleanText(
    body.name || body.user_name,
    120
  );

  const contact = cleanText(
    body.phone || body.contact,
    50
  );

  const requestedContent = cleanText(
  body.question ||
  body.request ||
  body.requested_content ||
  body.description,
  2000
);

  const language = normalizeLanguage(
    body.language
  );

  const paymentMethod = normalizePaymentMethod(
    body.paymentMethod || body.payment_method
  );

  if (
    !name ||
    !contact ||
    !requestedContent ||
    !paymentMethod
  ) {
    return json({
      success: false,
      error: "Name, phone, request and payment method are required."
    }, 400, request);
  }

  const reference = makeReference("BON-");

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    await insertCompatible(db, "bonoma_requests", {
      reference,
      user_name: name,
      name,
      contact,
      requested_content: requestedContent,
      description: requestedContent,
      currency: BONOMA_CURRENCY,
      price: BONOMA_PRICE,
      amount: BONOMA_PRICE,
      payment_method: paymentMethod,
      language,
      status: "PENDING",
      payment_status: "PENDING",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    const paymentInstructions = getPaymentInstructions(
      language,
      paymentMethod,
      reference,
      BONOMA_PRICE,
      BONOMA_CURRENCY
    );

    return json({
      success: true,
      message: paymentInstructions.status,
      reference,
      amount: BONOMA_PRICE,
      currency: BONOMA_CURRENCY,
      paymentMethod,
      language,
      direction: paymentInstructions.direction,
      paymentInstructions,
      status: "PENDING",
      paymentStatus: "PENDING"
    }, 200, request);

  } catch (error) {
    console.error(
      "BONOMA REQUEST ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "BONOMA request failed."
    }, 500, request);
  }
}

// =====================================================
// 24. SPONSOR REGISTRATION
// AMOUNT AND CURRENCY COME FROM SPONSOR FORM
// =====================================================

async function registerSponsor(request, env) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const name = cleanText(
    body.name ||
    body.contact_name ||
    body.owner_name,
    120
  );

  const organization = cleanText(
    body.organization ||
    body.company,
    180
  );

  const phone = cleanText(
    body.phone ||
    body.contact,
    50
  );

  const email = cleanText(
    body.email,
    150
  );

  const description = cleanText(
    body.description,
    2000
  );

  const amount = validAmount(body.amount);

  const currency = normalizeCurrency(
    body.currency || "RWF"
  );

  const language = normalizeLanguage(
    body.language
  );

  const paymentMethod = normalizePaymentMethod(
    body.paymentMethod || body.payment_method
  );

  if (
    !name ||
    !organization ||
    !phone ||
    !amount ||
    !currency ||
    !paymentMethod
  ) {
    return json({
      success: false,
      error: "Sponsor details, amount, currency and payment method are required."
    }, 400, request);
  }

  const reference = makeReference("SP-");

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    await insertCompatible(db, "sponsors", {
      reference,
      organization,
      name,
      contact_name: name,
      owner_name: name,
      contact: phone,
      phone,
      email,
      description,
      currency,
      amount,
      payment_method: paymentMethod,
      language,
      status: "PENDING",
      payment_status: "PENDING",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });

    // IMPORTANT:
    // Sponsor payment uses the sponsor's own amount and currency.
    // It must never use BONOMA_PRICE or BONOMA_CURRENCY.

    const paymentInstructions = getPaymentInstructions(
      language,
      paymentMethod,
      reference,
      amount,
      currency
    );

    return json({
      success: true,
      message: paymentInstructions.status,
      reference,
      amount,
      currency,
      paymentMethod,
      language,
      direction: paymentInstructions.direction,
      paymentInstructions,
      status: "PENDING",
      paymentStatus: "PENDING"
    }, 200, request);

  } catch (error) {
    console.error(
      "SPONSOR REGISTRATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Sponsor registration failed."
    }, 500, request);
  }
}

// =====================================================
// END OF PART 2B
// =====================================================
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.5.2
// PART 3 OF 4 — PAYMENT VERIFICATION + TREASURY
// + WITHDRAWAL REQUESTS (CORRECTED)
// =====================================================

// PART 1 ifite json(); PART 3 ikoresha jsonResponse().
function jsonResponse(data, status = 200, request = null) {
  return json(data, status, request);
}


// =====================================================
// 21. FIND PAYMENT SOURCE
// =====================================================

async function findPaymentSource(db, reference, sourceType = "") {
  const tables = {
    advertising: "advertisers",
    advertisers: "advertisers",
    bonoma: "bonoma_requests",
    bonoma_requests: "bonoma_requests",
    sponsor: "sponsors",
    sponsors: "sponsors"
  };

  const selectedTable = tables[String(sourceType || "").toLowerCase()];

  if (sourceType && !selectedTable) {
    return { success: false, error: "INVALID_PAYMENT_SOURCE" };
  }

  if (selectedTable) {
    const record = await db.prepare(`
      SELECT *
      FROM ${selectedTable}
      WHERE reference = ?
      LIMIT 1
    `).bind(reference).first();

    if (!record) {
      return { success: false, error: "PAYMENT_NOT_FOUND" };
    }

    return { success: true, table: selectedTable, record };
  }

  const found = [];

  for (const table of ["advertisers", "bonoma_requests", "sponsors"]) {
    const record = await db.prepare(`
      SELECT *
      FROM ${table}
      WHERE reference = ?
      LIMIT 1
    `).bind(reference).first();

    if (record) found.push({ table, record });
  }

  if (found.length === 0) {
    return { success: false, error: "PAYMENT_NOT_FOUND" };
  }

  if (found.length > 1) {
    return { success: false, error: "REFERENCE_IS_AMBIGUOUS" };
  }

  return {
    success: true,
    table: found[0].table,
    record: found[0].record
  };
}


// =====================================================
// 22. VERIFY INCOME PAYMENT — ADMIN ONLY
// =====================================================

async function verifyIncomePayment(request, env) {
  const auth = await requireAdmin(request, env);

  if (!auth || auth.success === false) {
    return jsonResponse({ success: false, error: "UNAUTHORIZED" }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const body = await readJson(request);

    const reference = cleanText(body.reference, 100);
    const sourceType = cleanText(
      body.sourceType || body.source_type || "",
      40
    ).toLowerCase();
    const note = cleanText(body.note || "", 500);

    if (!reference) {
      return jsonResponse({ success: false, error: "REFERENCE_REQUIRED" }, 400, request);
    }

    const source = await findPaymentSource(db, reference, sourceType);

    if (!source.success) {
      return jsonResponse({ success: false, error: source.error }, 404, request);
    }

    const table = source.table;
    const record = source.record;

    const currentStatus = String(
      record.payment_status || record.status || "PENDING"
    ).toUpperCase();

    if (["PAID", "COMPLETED", "CONFIRMED"].includes(currentStatus)) {
      return jsonResponse({
        success: true,
        alreadyVerified: true,
        message: "PAYMENT_ALREADY_VERIFIED",
        reference
      }, 200, request);
    }

    if (!["PENDING", "UNPAID"].includes(currentStatus)) {
      return jsonResponse({
        success: false,
        error: "PAYMENT_NOT_PENDING",
        currentStatus
      }, 409, request);
    }

    const amount = Number(record.amount ?? record.price ?? 0);
    const currency = normalizeCurrency(record.currency || "RWF");

    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !["RWF", "USD"].includes(currency)
    ) {
      return jsonResponse({
        success: false,
        error: "INVALID_PAYMENT_AMOUNT_OR_CURRENCY"
      }, 400, request);
    }

    const description = note || `Verified payment from ${table}`;

    // Batch ikora statements zombi muri transaction imwe.
    const results = await db.batch([
      db.prepare(`
        UPDATE ${table}
        SET status = 'PAID',
            payment_status = 'PAID'
        WHERE reference = ?
          AND UPPER(COALESCE(payment_status, status, 'PENDING'))
              IN ('PENDING', 'UNPAID')
      `).bind(reference),

      db.prepare(`
        INSERT INTO treasury_transactions (
          reference,
          transaction_type,
          source_type,
          source_reference,
          amount,
          currency,
          status,
          description,
          created_at
        )
        SELECT
          ?,
          'INCOME',
          ?,
          ?,
          ?,
          ?,
          'COMPLETED',
          ?,
          CURRENT_TIMESTAMP
        WHERE EXISTS (
          SELECT 1
          FROM ${table}
          WHERE reference = ?
            AND UPPER(COALESCE(payment_status, status, '')) = 'PAID'
        )
        AND NOT EXISTS (
          SELECT 1
          FROM treasury_transactions
          WHERE source_type = ?
            AND source_reference = ?
            AND transaction_type = 'INCOME'
        )
      `).bind(
        reference,
        table,
        reference,
        amount,
        currency,
        description,
        reference,
        table,
        reference
      )
    ]);

    const updated = Number(results?.[0]?.meta?.changes || 0);
    const inserted = Number(results?.[1]?.meta?.changes || 0);

    if (updated < 1 || inserted < 1) {
      return jsonResponse({
        success: false,
        error: "PAYMENT_VERIFICATION_NOT_COMPLETED"
      }, 409, request);
    }

    return jsonResponse({
      success: true,
      message: "PAYMENT_VERIFIED",
      reference,
      sourceType: table,
      amount,
      currency,
      status: "PAID"
    }, 200, request);

  } catch (error) {
    console.error("VERIFY PAYMENT ERROR:", error.message);
    return jsonResponse({
      success: false,
      error: "PAYMENT_VERIFICATION_FAILED"
    }, 500, request);
  }
}


// =====================================================
// 23. GET TREASURY BALANCE
// =====================================================

async function getTreasuryBalance(db, currency = "RWF") {
  await ensureDatabaseReady(db);

  const normalizedCurrency = normalizeCurrency(currency);

  const incomeResult = await db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM treasury_transactions
    WHERE UPPER(currency) = ?
      AND UPPER(transaction_type) IN ('INCOME', 'CREDIT')
      AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
  `).bind(normalizedCurrency).first();

  const expenseResult = await db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM treasury_transactions
    WHERE UPPER(currency) = ?
      AND UPPER(transaction_type) IN ('EXPENSE', 'DEBIT')
      AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
  `).bind(normalizedCurrency).first();

  const reservedResult = await db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM withdrawal_requests
    WHERE UPPER(currency) = ?
      AND UPPER(status) = 'APPROVED'
  `).bind(normalizedCurrency).first();

  const income = Number(incomeResult?.total || 0);
  const expenses = Number(expenseResult?.total || 0);
  const reserved = Number(reservedResult?.total || 0);

  return {
    currency: normalizedCurrency,
    income,
    expenses,
    reserved,
    balance: income - expenses,
    available: income - expenses - reserved
  };
}


// =====================================================
// 24. CREATE WITHDRAWAL REQUEST — ADMIN ONLY
// =====================================================

async function createWithdrawalRequest(request, env) {
  const auth = await requireAdmin(request, env);

  if (!auth || auth.success === false) {
    return jsonResponse({ success: false, error: "UNAUTHORIZED" }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const body = await readJson(request);

    const accountName = cleanText(
      body.account_name || body.accountName || body.name || "",
      120
    );

    const accountNumber = cleanText(
      body.account_number || body.accountNumber || body.phone || "",
      100
    );

    const method = cleanText(
      body.method || body.payment_method || "",
      40
    ).toUpperCase();

    const amount = Number(body.amount || 0);
    const currency = normalizeCurrency(body.currency || "RWF");

    const allowedMethods = ["MTN_MOMO", "AIRTEL_MONEY", "BANK"];

    if (!accountName || !accountNumber) {
      return jsonResponse({ success: false, error: "ACCOUNT_DETAILS_REQUIRED" }, 400, request);
    }

    if (!allowedMethods.includes(method)) {
      return jsonResponse({ success: false, error: "INVALID_WITHDRAWAL_METHOD" }, 400, request);
    }

    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !["RWF", "USD"].includes(currency)
    ) {
      return jsonResponse({ success: false, error: "INVALID_AMOUNT_OR_CURRENCY" }, 400, request);
    }

    const reference = makeReference("WD");

    await db.prepare(`
      INSERT INTO withdrawal_requests (
        reference,
        account_name,
        account_number,
        method,
        amount,
        currency,
        status,
        notes,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `).bind(
      reference,
      accountName,
      accountNumber,
      method,
      amount,
      currency,
      cleanText(body.notes || "", 500)
    ).run();

    return jsonResponse({
      success: true,
      message: "WITHDRAWAL_REQUEST_CREATED",
      reference,
      amount,
      currency,
      status: "PENDING"
    }, 200, request);

  } catch (error) {
    console.error("CREATE WITHDRAWAL ERROR:", error.message);
    return jsonResponse({ success: false, error: "WITHDRAWAL_REQUEST_FAILED" }, 500, request);
  }
}


// =====================================================
// 25. UPDATE WITHDRAWAL REQUEST
// ACTIONS: APPROVE / REJECT / PAID
// =====================================================

async function updateWithdrawalRequest(request, env) {
  const auth = await requireAdmin(request, env);

  if (!auth || auth.success === false) {
    return jsonResponse({ success: false, error: "UNAUTHORIZED" }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const body = await readJson(request);

    const reference = cleanText(body.reference, 100);
    const action = cleanText(body.action, 30).toUpperCase();
    const note = cleanText(
  body.note || body.notes || body.reason || body.admin_note || "",
  500
);

    if (!reference) {
      return jsonResponse({ success: false, error: "REFERENCE_REQUIRED" }, 400, request);
    }

    if (!["APPROVE", "REJECT", "PAID"].includes(action)) {
      return jsonResponse({ success: false, error: "INVALID_WITHDRAWAL_ACTION" }, 400, request);
    }

    const withdrawal = await db.prepare(`
      SELECT *
      FROM withdrawal_requests
      WHERE reference = ?
      LIMIT 1
    `).bind(reference).first();

    if (!withdrawal) {
      return jsonResponse({ success: false, error: "WITHDRAWAL_NOT_FOUND" }, 404, request);
    }

    const currentStatus = String(withdrawal.status || "PENDING").toUpperCase();

    // APPROVE: SQL igenzura amafaranga ahari mu gihe status ihindurwa.
    if (action === "APPROVE") {
      if (currentStatus !== "PENDING") {
        return jsonResponse({ success: false, error: "WITHDRAWAL_NOT_PENDING" }, 409, request);
      }

      const currency = normalizeCurrency(withdrawal.currency || "RWF");
      const amount = Number(withdrawal.amount || 0);

      if (!Number.isFinite(amount) || amount <= 0) {
        return jsonResponse({ success: false, error: "INVALID_WITHDRAWAL_AMOUNT" }, 400, request);
      }

      const result = await db.prepare(`
        UPDATE withdrawal_requests
        SET status = 'APPROVED',
            notes = CASE WHEN ? = '' THEN notes ELSE ? END,
            updated_at = CURRENT_TIMESTAMP
        WHERE reference = ?
          AND UPPER(status) = 'PENDING'
          AND amount <= (
            COALESCE((
              SELECT SUM(amount)
              FROM treasury_transactions
              WHERE UPPER(currency) = ?
                AND UPPER(transaction_type) IN ('INCOME', 'CREDIT')
                AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
            ), 0)
            -
            COALESCE((
              SELECT SUM(amount)
              FROM treasury_transactions
              WHERE UPPER(currency) = ?
                AND UPPER(transaction_type) IN ('EXPENSE', 'DEBIT')
                AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
            ), 0)
            -
            COALESCE((
              SELECT SUM(amount)
              FROM withdrawal_requests
              WHERE UPPER(currency) = ?
                AND UPPER(status) = 'APPROVED'
            ), 0)
          )
      `).bind(note, note, reference, currency, currency, currency).run();

      if (Number(result?.meta?.changes || 0) < 1) {
        return jsonResponse({
          success: false,
          error: "INSUFFICIENT_AVAILABLE_TREASURY_BALANCE_OR_STATUS_CHANGED"
        }, 409, request);
      }

      return jsonResponse({
        success: true,
        message: "WITHDRAWAL_APPROVED",
        reference,
        status: "APPROVED"
      }, 200, request);
    }

    // REJECT
    if (action === "REJECT") {
      if (currentStatus !== "PENDING") {
        return jsonResponse({
          success: false,
          error: "ONLY_PENDING_WITHDRAWALS_CAN_BE_REJECTED"
        }, 409, request);
      }

      const result = await db.prepare(`
        UPDATE withdrawal_requests
        SET status = 'REJECTED',
            notes = CASE WHEN ? = '' THEN notes ELSE ? END,
            updated_at = CURRENT_TIMESTAMP
        WHERE reference = ?
          AND UPPER(status) = 'PENDING'
      `).bind(note, note, reference).run();

      if (Number(result?.meta?.changes || 0) < 1) {
        return jsonResponse({ success: false, error: "WITHDRAWAL_STATUS_CHANGED" }, 409, request);
      }

      return jsonResponse({
        success: true,
        message: "WITHDRAWAL_REJECTED",
        reference,
        status: "REJECTED"
      }, 200, request);
    }

    // PAID
    if (action === "PAID") {
      if (currentStatus !== "APPROVED") {
        return jsonResponse({
          success: false,
          error: "ONLY_APPROVED_WITHDRAWALS_CAN_BE_MARKED_PAID"
        }, 409, request);
      }

      const amount = Number(withdrawal.amount || 0);
      const currency = normalizeCurrency(withdrawal.currency || "RWF");

      if (!Number.isFinite(amount) || amount <= 0) {
        return jsonResponse({ success: false, error: "INVALID_WITHDRAWAL_AMOUNT" }, 400, request);
      }

      const results = await db.batch([
        db.prepare(`
          UPDATE withdrawal_requests
          SET status = 'PAID',
              notes = CASE WHEN ? = '' THEN notes ELSE ? END,
              updated_at = CURRENT_TIMESTAMP
          WHERE reference = ?
            AND UPPER(status) = 'APPROVED'
        `).bind(note, note, reference),

        db.prepare(`
          INSERT INTO treasury_transactions (
            reference,
            transaction_type,
            source_type,
            source_reference,
            amount,
            currency,
            status,
            description,
            created_at
          )
          SELECT
            ?,
            'EXPENSE',
            'withdrawal',
            ?,
            ?,
            ?,
            'COMPLETED',
            ?,
            CURRENT_TIMESTAMP
          WHERE EXISTS (
            SELECT 1
            FROM withdrawal_requests
            WHERE reference = ?
              AND UPPER(status) = 'PAID'
          )
          AND NOT EXISTS (
            SELECT 1
            FROM treasury_transactions
            WHERE source_type = 'withdrawal'
              AND source_reference = ?
              AND transaction_type = 'EXPENSE'
          )
        `).bind(
          `WD-${reference}`,
          reference,
          amount,
          currency,
          note || "Approved treasury withdrawal",
          reference,
          reference
        )
      ]);

      const updated = Number(results?.[0]?.meta?.changes || 0);
      const inserted = Number(results?.[1]?.meta?.changes || 0);

      if (updated < 1 || inserted < 1) {
        return jsonResponse({
          success: false,
          error: "WITHDRAWAL_PAYMENT_RECORD_NOT_CREATED"
        }, 409, request);
      }

      return jsonResponse({
        success: true,
        message: "WITHDRAWAL_MARKED_AS_PAID",
        reference,
        amount,
        currency,
        status: "PAID"
      }, 200, request);
    }

  } catch (error) {
    console.error("UPDATE WITHDRAWAL ERROR:", error.message);
    return jsonResponse({ success: false, error: "WITHDRAWAL_UPDATE_FAILED" }, 500, request);
  }
}


// =====================================================
// 26. LIST WITHDRAWAL REQUESTS — ADMIN ONLY
// =====================================================

async function listWithdrawalRequests(request, env) {
  const auth = await requireAdmin(request, env);

  if (!auth || auth.success === false) {
    return jsonResponse({ success: false, error: "UNAUTHORIZED" }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const result = await db.prepare(`
      SELECT
        id,
        reference,
        account_name,
        account_number,
        method,
        amount,
        currency,
        status,
        notes,
        created_at,
        updated_at
      FROM withdrawal_requests
      ORDER BY created_at DESC
      LIMIT 500
    `).all();

    return jsonResponse({
      success: true,
      withdrawals: result.results || [],
      total: (result.results || []).length
    }, 200, request);

  } catch (error) {
    console.error("LIST WITHDRAWALS ERROR:", error.message);
    return jsonResponse({ success: false, error: "WITHDRAWAL_LIST_FAILED" }, 500, request);
  }
}


// =====================================================
// END OF PART 3 OF 4
// PART 4 FOLLOWS
// =====================================================// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.5.2
// PART 4 OF 4 — ADMIN API + TREASURY + SERVICES + ROUTER
// CORRECTED
// =====================================================


// =====================================================
// 30. ADMIN: DASHBOARD STATISTICS
// =====================================================

async function getAdminStats(request, env) {
  const admin = await requireAdmin(request, env);

  if (!admin || admin.success === false) {
    return json({
      success: false,
      error: "Unauthorized."
    }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const tables = [
      "usage_logs",
      "advertisers",
      "bonoma_requests",
      "sponsors",
      "withdrawal_requests"
    ];

    const counts = {};

    for (const table of tables) {
      const result = await db.prepare(
        `SELECT COUNT(*) AS total FROM "${table}"`
      ).first();

      counts[table] = Number(result?.total || 0);
    }

    const paidIncome = await db.prepare(`
      SELECT currency, SUM(amount) AS total
      FROM treasury_transactions
      WHERE UPPER(transaction_type) IN ('INCOME', 'CREDIT')
        AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
      GROUP BY currency
    `).all();

    const paidExpenses = await db.prepare(`
      SELECT currency, SUM(amount) AS total
      FROM treasury_transactions
      WHERE UPPER(transaction_type) IN ('EXPENSE', 'DEBIT')
        AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
      GROUP BY currency
    `).all();

    const pendingWithdrawals = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM withdrawal_requests
      WHERE UPPER(status) IN ('PENDING', 'APPROVED')
    `).first();

    const balanceRwf = await getTreasuryBalance(db, "RWF");
    const balanceUsd = await getTreasuryBalance(db, "USD");

    await writeAuditLog(
      db,
      "ADMIN_STATS_VIEWED",
      "Admin dashboard statistics viewed."
    );

    return json({
      success: true,
      stats: {
        totalQuestions: counts.usage_logs || 0,

        // Kwamamaza: alias ifasha Admin UI ishaje.
        totalAds: counts.advertisers || 0,
        totalAdvertisers: counts.advertisers || 0,

        totalBonomaRequests: counts.bonoma_requests || 0,
        totalSponsors: counts.sponsors || 0,
        totalWithdrawalRequests: counts.withdrawal_requests || 0,

        pendingWithdrawals: Number(
          pendingWithdrawals?.total || 0
        ),

        incomeByCurrency: paidIncome.results || [],
        expensesByCurrency: paidExpenses.results || [],

        // Amafaranga ntavangwa hagati ya RWF na USD.
        totalRevenueRwf: balanceRwf.income,
        totalRevenueUsd: balanceUsd.income,

        treasuryBalanceRwf: balanceRwf.balance,
        treasuryBalanceUsd: balanceUsd.balance,

        treasuryAvailableRwf: balanceRwf.available,
        treasuryAvailableUsd: balanceUsd.available
      }
    }, 200, request);

  } catch (error) {
    console.error("ADMIN STATS ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load statistics."
    }, 500, request);
  }
}


// =====================================================
// 31. ADMIN: VIEW REGISTRATION RECORDS
// =====================================================

async function getAdminRecords(request, env) {
  const admin = await requireAdmin(request, env);

  if (!admin || admin.success === false) {
    return json({
      success: false,
      error: "Unauthorized."
    }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const tables = [
      "advertisers",
      "bonoma_requests",
      "sponsors"
    ];

    const records = {};

    for (const table of tables) {
      const result = await db.prepare(`
        SELECT *
        FROM "${table}"
        ORDER BY created_at DESC
        LIMIT 200
      `).all();

      records[table] = result.results || [];
    }

    await writeAuditLog(
      db,
      "ADMIN_RECORDS_VIEWED",
      "Registration records viewed."
    );

    return json({
      success: true,
      records
    }, 200, request);

  } catch (error) {
    console.error("ADMIN RECORDS ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load records."
    }, 500, request);
  }
}


// =====================================================
// 32. ADMIN: TREASURY SUMMARY
// =====================================================

async function getTreasurySummary(request, env) {
  const admin = await requireAdmin(request, env);

  if (!admin || admin.success === false) {
    return json({
      success: false,
      error: "Unauthorized."
    }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const transactions = await db.prepare(`
      SELECT *
      FROM treasury_transactions
      ORDER BY created_at DESC
      LIMIT 300
    `).all();

    const income = await db.prepare(`
      SELECT currency, SUM(amount) AS total
      FROM treasury_transactions
      WHERE UPPER(transaction_type) IN ('INCOME', 'CREDIT')
        AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
      GROUP BY currency
    `).all();

    const expenses = await db.prepare(`
      SELECT currency, SUM(amount) AS total
      FROM treasury_transactions
      WHERE UPPER(transaction_type) IN ('EXPENSE', 'DEBIT')
        AND UPPER(status) IN ('COMPLETED', 'CONFIRMED')
      GROUP BY currency
    `).all();

    const pending = await db.prepare(`
      SELECT
        currency,
        SUM(amount) AS total,
        COUNT(*) AS count
      FROM withdrawal_requests
      WHERE UPPER(status) IN ('PENDING', 'APPROVED')
      GROUP BY currency
    `).all();

    const balanceRwf = await getTreasuryBalance(db, "RWF");
    const balanceUsd = await getTreasuryBalance(db, "USD");

    return json({
      success: true,
      treasury: {
        incomeByCurrency: income.results || [],
        expensesByCurrency: expenses.results || [],
        pendingWithdrawalsByCurrency: pending.results || [],
        transactions: transactions.results || [],

        balanceRwf,
        balanceUsd
      }
    }, 200, request);

  } catch (error) {
    console.error("TREASURY SUMMARY ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load treasury."
    }, 500, request);
  }
}


// =====================================================
// 33. ADMIN: AUDIT HISTORY
// =====================================================

async function getAdminAudit(request, env) {
  const admin = await requireAdmin(request, env);

  if (!admin || admin.success === false) {
    return json({
      success: false,
      error: "Unauthorized."
    }, 401, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const result = await db.prepare(`
      SELECT *
      FROM audit_logs
      ORDER BY created_at DESC
      LIMIT 300
    `).all();

    return json({
      success: true,
      auditLogs: result.results || []
    }, 200, request);

  } catch (error) {
    console.error("AUDIT LOG ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load audit history."
    }, 500, request);
  }
}


// =====================================================
// 34. ADMIN AND PUBLIC: LIST SERVICES
// USE app_services — NOT services
// =====================================================

async function listServices(request, env, adminOnly = false) {
  if (adminOnly) {
    const admin = await requireAdmin(request, env);

    if (!admin || admin.success === false) {
      return json({
        success: false,
        error: "Unauthorized."
      }, 401, request);
    }
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    let result;

    if (adminOnly) {
      result = await db.prepare(`
        SELECT
          id,
          service_key,
          category,
          name_rw,
          name_en,
          name_fr,
          name_sw,
          name_ar,
          description_rw,
          description_en,
          description_fr,
          description_sw,
          description_ar,
          price,
          currency,
          enabled,
          created_at,
          updated_at
        FROM app_services
        ORDER BY created_at DESC
        LIMIT 200
      `).all();

    } else {
      // Public API: isubiza columns za serivisi gusa.
      result = await db.prepare(`
        SELECT
          service_key,
          category,
          name_rw,
          name_en,
          name_fr,
          name_sw,
          name_ar,
          description_rw,
          description_en,
          description_fr,
          description_sw,
          description_ar,
          price,
          currency,
          enabled,
          created_at,
          updated_at
        FROM app_services
        WHERE enabled = 1
        ORDER BY created_at DESC
        LIMIT 200
      `).all();
    }

    return json({
      success: true,
      services: result.results || []
    }, 200, request);

  } catch (error) {
    console.error("SERVICES LIST ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load services."
    }, 500, request);
  }
}


// =====================================================
// 35. ADMIN: ADD OR UPDATE SERVICE
// PRICE + CURRENCY INCLUDED
// =====================================================

async function saveService(request, env) {
  const admin = await requireAdmin(request, env);

  if (!admin || admin.success === false) {
    return json({
      success: false,
      error: "Unauthorized."
    }, 401, request);
  }

  try {
    const body = await readJson(request);

    if (!body || typeof body !== "object") {
      return json({
        success: false,
        error: "Invalid JSON."
      }, 400, request);
    }

    const category = normalizeCategory(body.category);

    const language = normalizeLanguage(
      body.language || "rw"
    );

    const id = cleanText(
      body.id || body.service_key,
      100
    ) || makeReference("SRV-");

    const nameColumns = {
      Kinyarwanda: "name_rw",
      English: "name_en",
      French: "name_fr",
      Kiswahili: "name_sw",
      Arabic: "name_ar"
    };

    const descriptionColumns = {
      Kinyarwanda: "description_rw",
      English: "description_en",
      French: "description_fr",
      Kiswahili: "description_sw",
      Arabic: "description_ar"
    };

    const names = {
      name_rw: cleanText(body.name_rw, 120),
      name_en: cleanText(body.name_en, 120),
      name_fr: cleanText(body.name_fr, 120),
      name_sw: cleanText(body.name_sw, 120),
      name_ar: cleanText(body.name_ar, 120)
    };

    const descriptions = {
      description_rw: cleanText(body.description_rw, 1000),
      description_en: cleanText(body.description_en, 1000),
      description_fr: cleanText(body.description_fr, 1000),
      description_sw: cleanText(body.description_sw, 1000),
      description_ar: cleanText(body.description_ar, 1000)
    };

    const selectedNameColumn = nameColumns[language];
    const selectedDescriptionColumn =
      descriptionColumns[language];

    if (!names[selectedNameColumn]) {
      names[selectedNameColumn] = cleanText(
        body.name,
        120
      );
    }

    if (!descriptions[selectedDescriptionColumn]) {
      descriptions[selectedDescriptionColumn] =
        cleanText(body.description, 1000);
    }

    const hasName = Object.values(names).some(Boolean);
    const hasDescription =
      Object.values(descriptions).some(Boolean);

    if (!hasName || !hasDescription) {
      return json({
        success: false,
        error: "Service name and description are required."
      }, 400, request);
    }

    const enabled =
      body.active === false ||
      body.active === 0 ||
      body.active === "false" ||
      body.enabled === false ||
      body.enabled === 0 ||
      body.enabled === "false"
        ? 0
        : 1;

    // Igiciro cya 0 cyemewe kuri serivisi y'ubuntu.
    const rawPrice =
      body.price === undefined ||
      body.price === null ||
      body.price === ""
        ? null
        : Number(body.price);

    if (
      rawPrice !== null &&
      (
        !Number.isFinite(rawPrice) ||
        rawPrice < 0 ||
        rawPrice > 1000000000
      )
    ) {
      return json({
        success: false,
        error: "INVALID_SERVICE_PRICE"
      }, 400, request);
    }

    const db = getDB(env);
    await ensureDatabaseReady(db);

    const existing = await db.prepare(`
      SELECT id, price, currency
      FROM app_services
      WHERE service_key = ?
      LIMIT 1
    `).bind(id).first();

    // Niba Admin atohereje price/currency mu update,
    // ntidusibe igiciro cyari gisanzweho.
    const price = rawPrice !== null
      ? rawPrice
      : Number(existing?.price ?? 0);

    const currency = normalizeCurrency(
      body.currency || existing?.currency || "RWF"
    );

    if (!["RWF", "USD"].includes(currency)) {
      return json({
        success: false,
        error: "INVALID_SERVICE_CURRENCY"
      }, 400, request);
    }

    const now = new Date().toISOString();

    if (existing) {
      await db.prepare(`
        UPDATE app_services
        SET
          category = ?,
          name_rw = ?,
          name_en = ?,
          name_fr = ?,
          name_sw = ?,
          name_ar = ?,
          description_rw = ?,
          description_en = ?,
          description_fr = ?,
          description_sw = ?,
          description_ar = ?,
          price = ?,
          currency = ?,
          enabled = ?,
          updated_at = ?
        WHERE service_key = ?
      `).bind(
        category,
        names.name_rw,
        names.name_en,
        names.name_fr,
        names.name_sw,
        names.name_ar,
        descriptions.description_rw,
        descriptions.description_en,
        descriptions.description_fr,
        descriptions.description_sw,
        descriptions.description_ar,
        price,
        currency,
        enabled,
        now,
        id
      ).run();

    } else {
      await insertCompatible(db, "app_services", {
        service_key: id,
        category,
        ...names,
        ...descriptions,
        price,
        currency,
        enabled,
        created_at: now,
        updated_at: now
      });
    }

    await writeAuditLog(
      db,
      existing ? "SERVICE_UPDATED" : "SERVICE_CREATED",
      `${id} | ${category}`
    );

    return json({
      success: true,
      id,
      service_key: id,
      category,
      price,
      currency,
      enabled,
      active: enabled,
      message: existing
        ? "Service updated."
        : "Service created."
    }, 200, request);

  } catch (error) {
    console.error("SAVE SERVICE ERROR:", error.message);

    return json({
      success: false,
      error: "Could not save service."
    }, 500, request);
  }
}


// =====================================================
// 36. ADMIN: ACTIVATE / DEACTIVATE SERVICE
// =====================================================

async function changeServiceStatus(request, env) {
  const admin = await requireAdmin(request, env);

  if (!admin || admin.success === false) {
    return json({
      success: false,
      error: "Unauthorized."
    }, 401, request);
  }

  try {
    const body = await readJson(request);

    if (!body || typeof body !== "object") {
      return json({
        success: false,
        error: "Invalid JSON."
      }, 400, request);
    }

    const id = cleanText(
      body.id || body.service_key,
      100
    );

    const enabled =
      body.active === true ||
      body.active === 1 ||
      body.active === "true" ||
      body.enabled === true ||
      body.enabled === 1 ||
      body.enabled === "true"
        ? 1
        : 0;

    if (!id) {
      return json({
        success: false,
        error: "Service ID is required."
      }, 400, request);
    }

    const db = getDB(env);
    await ensureDatabaseReady(db);

    const existing = await db.prepare(`
      SELECT id
      FROM app_services
      WHERE service_key = ?
      LIMIT 1
    `).bind(id).first();

    if (!existing) {
      return json({
        success: false,
        error: "Service not found."
      }, 404, request);
    }

    await db.prepare(`
      UPDATE app_services
      SET
        enabled = ?,
        updated_at = ?
      WHERE service_key = ?
    `).bind(
      enabled,
      new Date().toISOString(),
      id
    ).run();

    await writeAuditLog(
      db,
      enabled ? "SERVICE_ACTIVATED" : "SERVICE_DEACTIVATED",
      id
    );

    return json({
      success: true,
      id,
      enabled,
      active: enabled,
      message: enabled
        ? "Service activated."
        : "Service deactivated."
    }, 200, request);

  } catch (error) {
    console.error("SERVICE STATUS ERROR:", error.message);

    return json({
      success: false,
      error: "Could not update service status."
    }, 500, request);
  }
}


// =====================================================
// 37. MAIN ROUTER
// =====================================================

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // FIX: regex yari yanditse nabi yakosowe.
    const path = url.pathname.replace(/\/+$/, "") || "/";

    const method = request.method.toUpperCase();

    try {
      // CORS PREFLIGHT
      if (method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: corsHeaders(
            request.headers.get("Origin")
          )
        });
      }

      // HEALTH CHECK
      if (
        method === "GET" &&
        (path === "/" || path === "/health")
      ) {
        return json({
          success: true,
          app: "URUMURI AI",
          version: APP_VERSION,
          model: GEMINI_MODEL,
          status: "online"
        }, 200, request);
      }

      // PUBLIC AI CHAT
      if (
        method === "POST" &&
        ["/chat", "/api/chat", "/ask"].includes(path)
      ) {
        return await handleAIChat(request, env);
      }

      // ADVERTISING REGISTRATION
      if (
        method === "POST" &&
        [
          "/advertising/register",
          "/api/advertising/register"
        ].includes(path)
      ) {
        return await registerAdvertiser(request, env);
      }

      // BONOMA REQUEST
      if (
        method === "POST" &&
        [
          "/bonoma/request",
          "/api/bonoma/request"
        ].includes(path)
      ) {
        return await createBonomaRequest(request, env);
      }

      // SPONSOR REGISTRATION
      if (
        method === "POST" &&
        [
          "/sponsors/register",
          "/api/sponsors/register"
        ].includes(path)
      ) {
        return await registerSponsor(request, env);
      }

      // PUBLIC SERVICES
      if (
        method === "GET" &&
        ["/services", "/api/services"].includes(path)
      ) {
        return await listServices(request, env, false);
      }

      // ADMIN WITHDRAWAL REQUEST
      if (
        method === "POST" &&
        [
          "/withdrawals/request",
          "/api/withdrawals/request"
        ].includes(path)
      ) {
        return await createWithdrawalRequest(request, env);
      }

      // ADMIN STATISTICS
      if (
        method === "GET" &&
        ["/admin/stats", "/api/admin/stats"].includes(path)
      ) {
        return await getAdminStats(request, env);
      }

      // ADMIN REGISTRATION RECORDS
      if (
        method === "GET" &&
        ["/admin/records", "/api/admin/records"].includes(path)
      ) {
        return await getAdminRecords(request, env);
      }

      // ADMIN TREASURY
      if (
        method === "GET" &&
        ["/admin/treasury", "/api/admin/treasury"].includes(path)
     
      ) {
        return await getTreasurySummary(request, env);
      }

      // ADMIN AUDIT HISTORY
      if (
        method === "GET" &&
        ["/admin/audit", "/api/admin/audit"].includes(path)
      ) {
        return await getAdminAudit(request, env);
      }

      // ADMIN WITHDRAWAL LIST
      if (
        method === "GET" &&
        ["/admin/withdrawals", "/api/admin/withdrawals"].includes(path)
      ) {
        return await listWithdrawalRequests(request, env);
      }

      // ADMIN PAYMENT VERIFICATION
      if (
        method === "POST" &&
        [
          "/admin/verify-payment",
          "/api/admin/verify-payment"
        ].includes(path)
      ) {
        return await verifyIncomePayment(request, env);
      }

      // ADMIN WITHDRAWAL UPDATE
      if (
        method === "POST" &&
        [
          "/admin/update-withdrawal",
          "/api/admin/update-withdrawal"
        ].includes(path)
      ) {
        return await updateWithdrawalRequest(request, env);
      }

      // ADMIN SERVICES LIST
      if (
        method === "GET" &&
        [
          "/admin/services",
          "/api/admin/services"
        ].includes(path)
      ) {
        return await listServices(request, env, true);
      }

      // ADMIN SAVE SERVICE
      if (
        method === "POST" &&
        [
          "/admin/services/save",
          "/api/admin/services/save"
        ].includes(path)
      ) {
        return await saveService(request, env);
      }

      // ADMIN CHANGE SERVICE STATUS
      if (
        method === "POST" &&
        [
          "/admin/services/status",
          "/api/admin/services/status"
        ].includes(path)
      ) {
        return await changeServiceStatus(request, env);
      }

      return json({
        success: false,
        error: "Route not found.",
        path
      }, 404, request);

    } catch (error) {
      console.error(
        "WORKER ROUTER ERROR:",
        error.message
      );

      return json({
        success: false,
        error: "Internal server error."
      }, 500, request);
    }
  }
};


// =====================================================
// ☀️ END OF URUMURI AI WORKER 3.5.2
// =====================================================
