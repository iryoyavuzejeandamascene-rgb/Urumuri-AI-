
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.4.0
// PART 1 OF 4
// CORE + SECURITY + DATABASE
// =====================================================

const APP_VERSION = "3.4.0";
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const APP_ORIGIN =
  "https://iryoyavuzejeandamascene-rgb.github.io";

const ALLOWED_ORIGIN = APP_ORIGIN;

// =====================================================
// 1. CORS
// =====================================================

function corsHeaders(origin) {
  const allowedOrigin =
    origin === ALLOWED_ORIGIN
      ? origin
      : ALLOWED_ORIGIN;

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods":
      "GET, POST, OPTIONS",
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

  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: {
        ...corsHeaders(origin),
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    }
  );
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
  const currency = cleanText(
    value,
    10
  ).toUpperCase();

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

    // Usage logs
    `CREATE TABLE IF NOT EXISTS usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT,
      category TEXT,
      question TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,

    // Daily statistics
    `CREATE TABLE IF NOT EXISTS daily_stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stat_date TEXT UNIQUE,
      total_requests INTEGER DEFAULT 0
    )`,

    // Advertisers
    `CREATE TABLE IF NOT EXISTS advertisers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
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
      price REAL,
      amount REAL,
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`,

    // BONOMA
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
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`,

    // Sponsors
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
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`,

    // Treasury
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

    // Withdrawals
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

    // Admin audit logs
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT,
      details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,

    // Dynamic services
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
      enabled INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )`
  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  // Add missing columns safely to existing tables.
  // Existing rows and tables are never deleted.

  const additions = {
    usage_logs: [
      ["reference", "TEXT"],
      ["question", "TEXT"]
    ],

    daily_stats: [
      ["total_requests", "INTEGER DEFAULT 0"]
    ],

    advertisers: [
      ["reference", "TEXT"],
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
      ["price", "REAL"],
      ["amount", "REAL"],
      ["status", "TEXT DEFAULT 'PENDING'"],
      ["payment_status", "TEXT DEFAULT 'PENDING'"],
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
      ["status", "TEXT DEFAULT 'PENDING'"],
      ["payment_status", "TEXT DEFAULT 'PENDING'"],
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
      ["status", "TEXT DEFAULT 'PENDING'"],
      ["payment_status", "TEXT DEFAULT 'PENDING'"],
      ["updated_at", "TEXT"]
    ]
  };

  for (const [table, columns] of Object.entries(additions)) {
    for (const [column, definition] of columns) {
      try {
        await db.prepare(
          `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`
        ).run();
      } catch (error) {
        // Existing column is expected.
        if (!String(error.message).toLowerCase().includes("duplicate column")) {
          console.error(
            "DATABASE COLUMN CHECK:",
            table,
            column,
            error.message
          );
        }
      }
    }
  }

  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS
    idx_advertisers_reference
    ON advertisers(reference)
  `).run();

  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS
    idx_bonoma_reference
    ON bonoma_requests(reference)
  `).run();

  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS
    idx_sponsors_reference
    ON sponsors(reference)
  `).run();

  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS
    idx_treasury_reference
    ON treasury_transactions(reference)
  `).run();

  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS
    idx_withdrawal_reference
    ON withdrawal_requests(reference)
  `).run();
}

// =====================================================
// 9. COMPATIBLE DATABASE INSERT
// =====================================================

async function insertCompatible(
  db,
  table,
  values
) {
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
  const placeholders = columns.map(() => "?").join(", ");

  const sql = `
    INSERT INTO ${table}
    (${columns.join(", ")})
    VALUES (${placeholders})
  `;

  return db.prepare(sql)
    .bind(...columns.map(column => values[column]))
    .run();
}

// =====================================================
// 10. ADMIN PASSWORD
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
    bodyPassword = cleanText(body.adminPassword, 300);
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

async function writeAuditLog(
  db,
  action,
  details = ""
) {
  await insertCompatible(db, "audit_logs", {
    action: cleanText(action, 120),
    details: cleanText(details, 2000),
    created_at: new Date().toISOString()
  });
}

// =====================================================
// END OF PART 1 OF 4
// =====================================================
    
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.4.0
// PART 2 OF 4
// GEMINI + LANGUAGES + USAGE + ADVERTISING
// BONOMA + SPONSORS
// =====================================================


// =====================================================
// 12. CATEGORY NORMALIZATION
// IBYICIRO 3 GUSA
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

  // Default category if no valid category is supplied.
  return "EDUCATION";
}


// =====================================================
// 13. LANGUAGE NORMALIZATION
// INDIMI 5
// =====================================================

function normalizeLanguage(value) {
  const language = cleanText(value, 30)
    .toLowerCase();

  const allowedLanguages = {
    rw: "Kinyarwanda",
    rw-rw: "Kinyarwanda",
    kinyarwanda: "Kinyarwanda",

    en: "English",
    en-us: "English",
    en-gb: "English",
    english: "English",

    fr: "French",
    fr-fr: "French",
    français: "French",
    french: "French",

    sw: "Kiswahili",
    sw-ke: "Kiswahili",
    sw-tz: "Kiswahili",
    kiswahili: "Kiswahili",
    swahili: "Kiswahili",

    ar: "Arabic",
    ar-sa: "Arabic",
    arabic: "Arabic",
    العربية: "Arabic"
  };

  return allowedLanguages[language] || "Kinyarwanda";
}


// =====================================================
// 14. RECORD USAGE
// =====================================================

async function recordUsage(
  db,
  category,
  question = ""
) {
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
    INSERT INTO daily_stats (
      stat_date,
      total_requests
    )
    VALUES (date('now'), 1)
    ON CONFLICT(stat_date)
    DO UPDATE SET
      total_requests =
        daily_stats.total_requests + 1
  `).run();

  return reference;
}


// =====================================================
// 15. GEMINI AI CHAT
// =====================================================

async function askGemini(
  env,
  question,
  category,
  language
) {
  const apiKey = env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured."
    );
  }

  const safeQuestion = cleanText(question, 8000);

  if (!safeQuestion) {
    throw new Error("Question is empty.");
  }

  const safeCategory = normalizeCategory(category);
  const safeLanguage = normalizeLanguage(language);

  const systemInstruction = `
Uri Urumuri AI, umufasha w'abantu.

Intego yawe ni ugutanga ibisubizo by'ingirakamaro,
bisobanutse, byubaka kandi byubahiriza umutekano.

IBYICIRO BYEMEWE NI BITATU GUSA:

1. EDUCATION:
Uburezi, amasomo n'ubumenyi.

2. UBUCURUZI:
Ubucuruzi, imishinga n'iterambere.

3. UBUVUZI:
Amakuru rusange ajyanye n'ubuzima.

Icyiciro cy'ikibazo:
${safeCategory}

URURIMI RUGOMBA GUKORESHWA:
${safeLanguage}

AMABWIRIZA Y'URURIMI:

- Subiza mu rurimi rwatoranyijwe n'ukoresha.
- Ntuhindure ururimi keretse abigusabye.
- Koresha imvugo isobanutse kandi yoroshye.
- Mu Kinyarwanda, subiza mu Kinyarwanda.
- Mu Cyongereza, subiza mu Cyongereza.
- Mu Gifaransa, subiza mu Gifaransa.
- Mu Kiswahili, subiza mu Kiswahili.
- Mu Cyarabu, subiza mu Cyarabu.
- Mu Cyarabu, koresha inyandiko isanzwe ya Arabic.

AMABWIRIZA Y'UMUTEKANO:

- Ntuhimbe amakuru utazi.
- Ntutanga amakuru y'ubuvuzi nk'aho ari isuzuma ry'umuganga.
- Ku bibazo by'ubuzima, tanga amakuru rusange kandi
  werekane igihe umuntu agomba kugana inzobere.
- Ntutanga amabwiriza ashobora gushyira umuntu mu kaga.
- Subiza mu buryo bwubaha kandi bufasha abantu.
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
        parts: [
          {
            text: systemInstruction
          }
        ]
      },

      contents: [
        {
          role: "user",
          parts: [
            {
              text: safeQuestion
            }
          ]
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
    console.error(
      "GEMINI INVALID JSON:",
      response.status
    );

    throw new Error(
      "Gemini returned an invalid response."
    );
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
    throw new Error(
      "Gemini returned an empty response."
    );
  }

  return answer;
}


// =====================================================
// 16. PUBLIC AI CHAT HANDLER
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
    body.question ||
    body.message ||
    body.prompt,
    8000
  );

  const category = normalizeCategory(
    body.category
  );

  const language = normalizeLanguage(
    body.language
  );

  if (!question) {
    return json({
      success: false,
      error: "Andika ikibazo cyawe."
    }, 400, request);
  }

  try {
    const answer = await askGemini(
      env,
      question,
      category,
      language
    );

    if (
      typeof answer !== "string" ||
      !answer.trim()
    ) {
      throw new Error(
        "Gemini returned an invalid answer."
      );
    }

    // Logging failure must not cancel a successful answer.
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
      error:
        "Urumuri AI ntiyashoboye gusubiza ubu. Ongera ugerageze nyuma.",
      details: error.message
    }, 502, request);
  }
}


// =====================================================
// 17. ADVERTISING PRICES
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


function getAdvertisingPrice(
  country,
  duration
) {
  const safeCountry = cleanText(
    country,
    60
  ).toUpperCase();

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

  const allowedDurations = [
    "daily",
    "weekly",
    "monthly"
  ];

  if (!allowedDurations.includes(safeDuration)) {
    return null;
  }

  return {
    currency: priceGroup.currency,
    amount: priceGroup[safeDuration],
    duration: safeDuration
  };
}


// =====================================================
// 18. ADVERTISER REGISTRATION
// =====================================================

async function registerAdvertiser(
  request,
  env
) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const ownerName = cleanText(
    body.name ||
    body.owner_name,
    120
  );

  const phone = cleanText(
    body.phone ||
    body.contact,
    40
  );

  const email = cleanText(
    body.email,
    150
  );

  const business = cleanText(
    body.business ||
    body.business_name,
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

  if (
    !ownerName ||
    !phone ||
    !business ||
    !country
  ) {
    return json({
      success: false,
      error: "Uzuza amakuru yose asabwa."
    }, 400, request);
  }

  const pricing = getAdvertisingPrice(
    country,
    duration
  );

  if (!pricing) {
    return json({
      success: false,
      error: "Advertising duration is invalid."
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

    await insertCompatible(
      db,
      "advertisers",
      {
        reference,
        owner_name: ownerName,
        business,
        business_name: business,
        contact: phone,
        phone,
        email,
        country,
        currency: pricing.currency,
        advert_type: duration,
        duration_days: durationDays,
        days: durationDays,
        price: pricing.amount,
        amount: pricing.amount,
        status: "PENDING",
        payment_status: "PENDING",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    );

    return json({
      success: true,
      message:
        "Kwamamaza byakiriwe. Birasaba kwemezwa kw'ubwishyu mbere yo gutangira.",
      reference,
      amount: pricing.amount,
      currency: pricing.currency,
      duration,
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
      error: "Kwamamaza ntibyashoboye kwandikwa."
    }, 500, request);
  }
}


// =====================================================
// 19. BONOMA / PREMIUM ACCESS
// =====================================================

const BONOMA_PRICE = 200;
const BONOMA_CURRENCY = "RWF";


async function createBonomaRequest(
  request,
  env
) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const name = cleanText(
    body.name ||
    body.user_name,
    120
  );

  const contact = cleanText(
    body.phone ||
    body.contact,
    50
  );

  const requestedContent = cleanText(
    body.question ||
    body.requested_content ||
    body.description,
    2000
  );

  if (!name || !contact || !requestedContent) {
    return json({
      success: false,
      error: "Uzuza izina, telefoni n'icyo usaba."
    }, 400, request);
  }

  const reference = makeReference("BON-");

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    await insertCompatible(
      db,
      "bonoma_requests",
      {
        reference,
        user_name: name,
        name,
        contact,
        requested_content: requestedContent,
        description: requestedContent,
        currency: BONOMA_CURRENCY,
        price: BONOMA_PRICE,
        amount: BONOMA_PRICE,
        status: "PENDING",
        payment_status: "PENDING",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    );

    return json({
      success: true,
      message:
        "Ubusabe bwa BONOMA bwakiriwe. Buzemezwa nyuma yo kugenzura ubwishyu.",
      reference,
      amount: BONOMA_PRICE,
      currency: BONOMA_CURRENCY,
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
      error: "BONOMA request ntiyashoboye kwandikwa."
    }, 500, request);
  }
}


// =====================================================
// 20. SPONSOR REGISTRATION
// =====================================================

async function registerSponsor(
  request,
  env
) {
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

  if (
    !name ||
    !organization ||
    !phone ||
    !amount ||
    !currency
  ) {
    return json({
      success: false,
      error:
        "Amakuru y'umuterankunga, amafaranga n'ifaranga birasabwa."
    }, 400, request);
  }

  if (amount > 1000000000) {
    return json({
      success: false,
      error: "Amafaranga arenze umubare wemerewe."
    }, 400, request);
  }

  const reference = makeReference("SP-");

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    await insertCompatible(
      db,
      "sponsors",
      {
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
        status: "PENDING",
        payment_status: "PENDING",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    );

    return json({
      success: true,
      message:
        "Ubutumwa bw'umuterankunga bwakiriwe. Amafaranga azabarwa muri Treasury ari uko ubwishyu bwemejwe.",
      reference,
      amount,
      currency,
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
      error: "Sponsor registration ntiyashoboye kwandikwa."
    }, 500, request);
  }
}


// =====================================================
// END OF PART 2 OF 4
// =====================================================
  
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.4.0
// PART 3 OF 4
// TREASURY + PAYMENT VERIFICATION + WITHDRAWALS
// =====================================================


// =====================================================
// 21. FIND PAYMENT SOURCE
// =====================================================

async function findPaymentSource(db, reference) {
  const safeReference = cleanText(reference, 100);

  if (!safeReference) {
    return null;
  }

  const sources = [
    {
      table: "advertisers",
      type: "ADVERTISING"
    },
    {
      table: "bonoma_requests",
      type: "BONOMA"
    },
    {
      table: "sponsors",
      type: "SPONSOR"
    }
  ];

  for (const source of sources) {
    const result = await db.prepare(`
      SELECT *
      FROM ${source.table}
      WHERE reference = ?
      LIMIT 1
    `).bind(safeReference).first();

    if (result) {
      return {
        table: source.table,
        type: source.type,
        record: result
      };
    }
  }

  return null;
}


// =====================================================
// 22. VERIFY INCOME PAYMENT
// ADMIN CONFIRMATION REQUIRED
// =====================================================

async function verifyIncomePayment(
  request,
  env
) {
  if (!await requireAdmin(request, env)) {
    return json({
      success: false,
      error: "Admin authorization required."
    }, 401, request);
  }

  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const reference = cleanText(
    body.reference,
    100
  );

  if (!reference) {
    return json({
      success: false,
      error: "Payment reference is required."
    }, 400, request);
  }

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    const source = await findPaymentSource(
      db,
      reference
    );

    if (!source) {
      return json({
        success: false,
        error: "Payment reference not found."
      }, 404, request);
    }

    if (
      String(source.record.payment_status).toUpperCase() === "PAID"
    ) {
      return json({
        success: false,
        error: "Payment was already confirmed."
      }, 409, request);
    }

    const amount = validAmount(
      source.record.amount ||
      source.record.price
    );

    const currency = normalizeCurrency(
      source.record.currency
    );

    if (!amount || !currency) {
      return json({
        success: false,
        error: "Invalid payment amount or currency."
      }, 400, request);
    }

    const paymentMethod = cleanText(
      body.paymentMethod ||
      body.payment_method ||
      "MANUAL_ADMIN_VERIFICATION",
      60
    );

    const note = cleanText(
      body.note,
      1000
    );

    const now = new Date().toISOString();

    // Only the Admin can call this operation.
    await db.prepare(`
      UPDATE ${source.table}
      SET
        payment_status = 'PAID',
        status = 'PAID',
        updated_at = ?
      WHERE reference = ?
        AND UPPER(payment_status) != 'PAID'
    `).bind(now, reference).run();

    const transactionReference =
      makeReference("TR-IN-");

    await insertCompatible(
      db,
      "treasury_transactions",
      {
        reference: transactionReference,
        source_type: source.type,
        source_reference: reference,
        transaction_type: "INCOME",
        description:
          `${source.type} payment confirmed by Admin. ${note}`,
        currency,
        amount,
        status: "CONFIRMED",
        created_at: now
      }
    );

    await writeAuditLog(
      db,
      "INCOME_PAYMENT_CONFIRMED",
      JSON.stringify({
        reference,
        transactionReference,
        source: source.type,
        amount,
        currency,
        paymentMethod
      })
    );

    return json({
      success: true,
      message: "Payment confirmed by Admin.",
      reference,
      transactionReference,
      amount,
      currency,
      paymentStatus: "PAID"
    }, 200, request);

  } catch (error) {
    console.error(
      "PAYMENT VERIFICATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Payment verification failed."
    }, 500, request);
  }
}


// =====================================================
// 23. CREATE WITHDRAWAL REQUEST
// ADMIN ONLY
// =====================================================

async function createWithdrawal(
  request,
  env
) {
  if (!await requireAdmin(request, env)) {
    return json({
      success: false,
      error: "Admin authorization required."
    }, 401, request);
  }

  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const amount = validAmount(body.amount);

  const currency = normalizeCurrency(
    body.currency || "RWF"
  );

  const method = cleanText(
    body.method,
    40
  ).toUpperCase();

  const accountName = cleanText(
    body.accountName ||
    body.account_name,
    120
  );

  const accountNumber = cleanText(
    body.accountNumber ||
    body.account_number,
    100
  );

  const allowedMethods = [
    "MTN_MOMO",
    "AIRTEL_MONEY",
    "BANK"
  ];

  if (
    !amount ||
    !currency ||
    !allowedMethods.includes(method) ||
    !accountName ||
    !accountNumber
  ) {
    return json({
      success: false,
      error: "Withdrawal details are incomplete or invalid."
    }, 400, request);
  }

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    const reference = makeReference("WD-");
    const now = new Date().toISOString();

    await insertCompatible(
      db,
      "withdrawal_requests",
      {
        reference,
        method,
        account_name: accountName,
        account_number: accountNumber,
        currency,
        amount,
        status: "PENDING",
        notes: cleanText(body.notes, 1000),
        created_at: now,
        updated_at: now
      }
    );

    await writeAuditLog(
      db,
      "WITHDRAWAL_CREATED",
      JSON.stringify({
        reference,
        amount,
        currency,
        method
      })
    );

    return json({
      success: true,
      message:
        "Withdrawal request created. It is awaiting approval.",
      reference,
      amount,
      currency,
      method,
      status: "PENDING"
    }, 200, request);

  } catch (error) {
    console.error(
      "WITHDRAWAL CREATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Could not create withdrawal request."
    }, 500, request);
  }
}


// =====================================================
// 24. UPDATE WITHDRAWAL STATUS
// ADMIN ONLY
// =====================================================

async function updateWithdrawal(
  request,
  env
) {
  if (!await requireAdmin(request, env)) {
    return json({
      success: false,
      error: "Admin authorization required."
    }, 401, request);
  }

  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const reference = cleanText(
    body.reference,
    100
  );

  const newStatus = cleanText(
    body.status,
    30
  ).toUpperCase();

  const allowedStatuses = [
    "APPROVED",
    "REJECTED",
    "PAID"
  ];

  if (
    !reference ||
    !allowedStatuses.includes(newStatus)
  ) {
    return json({
      success: false,
      error: "Invalid withdrawal reference or status."
    }, 400, request);
  }

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    const withdrawal = await db.prepare(`
      SELECT *
      FROM withdrawal_requests
      WHERE reference = ?
      LIMIT 1
    `).bind(reference).first();

    if (!withdrawal) {
      return json({
        success: false,
        error: "Withdrawal request not found."
      }, 404, request);
    }

    if (
      String(withdrawal.status).toUpperCase() !== "PENDING" &&
      String(withdrawal.status).toUpperCase() !== "APPROVED"
    ) {
      return json({
        success: false,
        error: "Withdrawal has already been finalized."
      }, 409, request);
    }

    const now = new Date().toISOString();

    await db.prepare(`
      UPDATE withdrawal_requests
      SET status = ?, updated_at = ?
      WHERE reference = ?
    `).bind(
      newStatus,
      now,
      reference
    ).run();

    await writeAuditLog(
      db,
      "WITHDRAWAL_STATUS_UPDATED",
      JSON.stringify({
        reference,
        oldStatus: withdrawal.status,
        newStatus
      })
    );

    return json({
      success: true,
      reference,
      status: newStatus,
      message: "Withdrawal status updated."
    }, 200, request);

  } catch (error) {
    console.error(
      "WITHDRAWAL UPDATE ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Could not update withdrawal status."
    }, 500, request);
  }
}


// =====================================================
// 25. LIST WITHDRAWALS
// ADMIN ONLY
// =====================================================

async function listWithdrawals(
  request,
  env
) {
  if (!await requireAdmin(request, env)) {
    return json({
      success: false,
      error: "Admin authorization required."
    }, 401, request);
  }

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    const result = await db.prepare(`
      SELECT
        reference,
        method,
        account_name,
        account_number,
        currency,
        amount,
        status,
        notes,
        created_at,
        updated_at
      FROM withdrawal_requests
      ORDER BY id DESC
      LIMIT 200
    `).all();

    return json({
      success: true,
      withdrawals: result.results || []
    }, 200, request);

  } catch (error) {
    console.error(
      "WITHDRAWAL LIST ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Could not load withdrawals."
    }, 500, request);
  }
}


// =====================================================
// END OF PART 3 OF 4
// =====================================================
3
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.4.0
// PART 4 OF 4
// ADMIN + TREASURY + DYNAMIC SERVICES + ROUTER
// =====================================================


// =====================================================
// 26. ADMIN AUTHORIZATION HELPER
// =====================================================

async function adminOnly(request, env) {
  const authorized = await requireAdmin(request, env);

  if (!authorized) {
    return json({
      success: false,
      error: "Admin authorization required."
    }, 401, request);
  }

  return null;
}


// =====================================================
// 27. ADMIN STATISTICS
// =====================================================

async function getAdminStats(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const usage = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM usage_logs
    `).first();

    const advertising = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM advertisers
    `).first();

    const bonoma = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM bonoma_requests
    `).first();

    const sponsors = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM sponsors
    `).first();

    const pendingWithdrawals = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM withdrawal_requests
      WHERE UPPER(status) = 'PENDING'
    `).first();

    const paidAdvertising = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM advertisers
      WHERE UPPER(payment_status) = 'PAID'
    `).first();

    const paidBonoma = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM bonoma_requests
      WHERE UPPER(payment_status) = 'PAID'
    `).first();

    const paidSponsors = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM sponsors
      WHERE UPPER(payment_status) = 'PAID'
    `).first();

    return json({
      success: true,
      statistics: {
        totalQuestions: Number(usage?.total || 0),
        totalAdvertisingRequests:
          Number(advertising?.total || 0),
        totalBonomaRequests:
          Number(bonoma?.total || 0),
        totalSponsors:
          Number(sponsors?.total || 0),
        pendingWithdrawals:
          Number(pendingWithdrawals?.total || 0),
        paidAdvertising:
          Number(paidAdvertising?.total || 0),
        paidBonoma:
          Number(paidBonoma?.total || 0),
        paidSponsors:
          Number(paidSponsors?.total || 0)
      }
    }, 200, request);

  } catch (error) {
    console.error("ADMIN STATS ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load admin statistics."
    }, 500, request);
  }
}


// =====================================================
// 28. ADMIN RECORDS
// =====================================================

async function getAdminRecords(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const [advertisers, bonoma, sponsors] =
      await Promise.all([

        db.prepare(`
          SELECT *
          FROM advertisers
          ORDER BY id DESC
          LIMIT 200
        `).all(),

        db.prepare(`
          SELECT *
          FROM bonoma_requests
          ORDER BY id DESC
          LIMIT 200
        `).all(),

        db.prepare(`
          SELECT *
          FROM sponsors
          ORDER BY id DESC
          LIMIT 200
        `).all()
      ]);

    return json({
      success: true,
      advertisers: advertisers.results || [],
      bonoma: bonoma.results || [],
      sponsors: sponsors.results || []
    }, 200, request);

  } catch (error) {
    console.error("ADMIN RECORDS ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load admin records."
    }, 500, request);
  }
}


// =====================================================
// 29. TREASURY REPORT
// REPORTS ARE SEPARATED BY CURRENCY
// =====================================================

async function getTreasuryReport(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const income = await db.prepare(`
      SELECT
        currency,
        SUM(amount) AS total
      FROM treasury_transactions
      WHERE
        UPPER(transaction_type) = 'INCOME'
        AND UPPER(status) = 'CONFIRMED'
      GROUP BY currency
    `).all();

    const expenses = await db.prepare(`
      SELECT
        currency,
        SUM(amount) AS total
      FROM treasury_transactions
      WHERE
        UPPER(transaction_type) = 'OUTGOING'
        AND UPPER(status) = 'CONFIRMED'
      GROUP BY currency
    `).all();

    const pending = await db.prepare(`
      SELECT
        currency,
        SUM(amount) AS total
      FROM withdrawal_requests
      WHERE UPPER(status) IN ('PENDING', 'APPROVED')
      GROUP BY currency
    `).all();

    const withdrawn = await db.prepare(`
      SELECT
        currency,
        SUM(amount) AS total
      FROM withdrawal_requests
      WHERE UPPER(status) = 'PAID'
      GROUP BY currency
    `).all();

    const transactions = await db.prepare(`
      SELECT *
      FROM treasury_transactions
      ORDER BY id DESC
      LIMIT 200
    `).all();

    const withdrawals = await db.prepare(`
      SELECT
        reference,
        method,
        account_name,
        currency,
        amount,
        status,
        created_at,
        updated_at
      FROM withdrawal_requests
      ORDER BY id DESC
      LIMIT 200
    `).all();

    return json({
      success: true,
      incomeByCurrency: income.results || [],
      expensesByCurrency: expenses.results || [],
      pendingWithdrawalsByCurrency: pending.results || [],
      withdrawnByCurrency: withdrawn.results || [],
      transactions: transactions.results || [],
      withdrawals: withdrawals.results || []
    }, 200, request);

  } catch (error) {
    console.error("TREASURY REPORT ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load Treasury report."
    }, 500, request);
  }
}


// =====================================================
// 30. ADMIN AUDIT LOGS
// =====================================================

async function getAuditLogs(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const result = await db.prepare(`
      SELECT *
      FROM audit_logs
      ORDER BY id DESC
      LIMIT 200
    `).all();

    return json({
      success: true,
      logs: result.results || []
    }, 200, request);

  } catch (error) {
    console.error("AUDIT LOG ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load audit logs."
    }, 500, request);
  }
}


// =====================================================
// 31. PUBLIC SERVICES
// ONLY ENABLED SERVICES ARE RETURNED
// =====================================================

async function getPublicServices(request, env) {
  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const result = await db.prepare(`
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
        description_ar
      FROM app_services
      WHERE enabled = 1
      ORDER BY id ASC
    `).all();

    return json({
      success: true,
      services: result.results || []
    }, 200, request);

  } catch (error) {
    console.error("PUBLIC SERVICES ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load services."
    }, 500, request);
  }
}


// =====================================================
// 32. ADMIN LIST SERVICES
// =====================================================

async function getAdminServices(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const result = await db.prepare(`
      SELECT *
      FROM app_services
      ORDER BY id DESC
      LIMIT 300
    `).all();

    return json({
      success: true,
      services: result.results || []
    }, 200, request);

  } catch (error) {
    console.error("ADMIN SERVICES ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load services."
    }, 500, request);
  }
}


// =====================================================
// 33. ADMIN ADD OR UPDATE SERVICE
// =====================================================

async function saveAdminService(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const serviceKey = cleanText(
    body.service_key,
    60
  ).toLowerCase();

  const category = normalizeCategory(
    body.category
  );

  const nameRW = cleanText(body.name_rw, 150);
  const nameEN = cleanText(body.name_en, 150);
  const nameFR = cleanText(body.name_fr, 150);
  const nameSW = cleanText(body.name_sw, 150);
  const nameAR = cleanText(body.name_ar, 150);

  const descriptionRW = cleanText(
    body.description_rw, 1000
  );

  const descriptionEN = cleanText(
    body.description_en, 1000
  );

  const descriptionFR = cleanText(
    body.description_fr, 1000
  );

  const descriptionSW = cleanText(
    body.description_sw, 1000
  );

  const descriptionAR = cleanText(
    body.description_ar, 1000
  );

  if (
    !/^[a-z0-9_-]{2,60}$/.test(serviceKey) ||
    !nameRW ||
    !nameEN ||
    !nameFR ||
    !nameSW ||
    !nameAR
  ) {
    return json({
      success: false,
      error:
        "Service key and all five translated names are required."
    }, 400, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const existing = await db.prepare(`
      SELECT id
      FROM app_services
      WHERE service_key = ?
      LIMIT 1
    `).bind(serviceKey).first();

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
          updated_at = ?
        WHERE service_key = ?
      `).bind(
        category,
        nameRW,
        nameEN,
        nameFR,
        nameSW,
        nameAR,
        descriptionRW,
        descriptionEN,
        descriptionFR,
        descriptionSW,
        descriptionAR,
        now,
        serviceKey
      ).run();

    } else {
      await insertCompatible(db, "app_services", {
        service_key: serviceKey,
        category,
        name_rw: nameRW,
        name_en: nameEN,
        name_fr: nameFR,
        name_sw: nameSW,
        name_ar: nameAR,
        description_rw: descriptionRW,
        description_en: descriptionEN,
        description_fr: descriptionFR,
        description_sw: descriptionSW,
        description_ar: descriptionAR,
        enabled: 1,
        created_at: now,
        updated_at: now
      });
    }

    await writeAuditLog(
      db,
      existing ? "SERVICE_UPDATED" : "SERVICE_CREATED",
      serviceKey
    );

    return json({
      success: true,
      message: existing
        ? "Service updated successfully."
        : "Service created successfully.",
      serviceKey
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
// 34. ADMIN ENABLE OR DISABLE SERVICE
// =====================================================

async function setAdminServiceStatus(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400, request);
  }

  const serviceKey = cleanText(
    body.service_key,
    60
  ).toLowerCase();

  const enabled = body.enabled === true ||
    body.enabled === 1 ||
    body.enabled === "1";

  if (!/^[a-z0-9_-]{2,60}$/.test(serviceKey)) {
    return json({
      success: false,
      error: "Invalid service key."
    }, 400, request);
  }

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const result = await db.prepare(`
      UPDATE app_services
      SET enabled = ?, updated_at = ?
      WHERE service_key = ?
    `).bind(
      enabled ? 1 : 0,
      new Date().toISOString(),
      serviceKey
    ).run();

    if (!result.meta?.changes) {
      return json({
        success: false,
        error: "Service not found."
      }, 404, request);
    }

    await writeAuditLog(
      db,
      enabled ? "SERVICE_ENABLED" : "SERVICE_DISABLED",
      serviceKey
    );

    return json({
      success: true,
      serviceKey,
      enabled,
      message: enabled
        ? "Service enabled."
        : "Service disabled."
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
// 35. ADMIN SUMMARY
// =====================================================

async function getAdminSummary(request, env) {
  const denied = await adminOnly(request, env);
  if (denied) return denied;

  try {
    const db = getDB(env);
    await ensureDatabaseReady(db);

    const stats = await db.prepare(`
      SELECT COUNT(*) AS total
      FROM usage_logs
    `).first();

    const income = await db.prepare(`
      SELECT currency, SUM(amount) AS total
      FROM treasury_transactions
      WHERE
        UPPER(transaction_type) = 'INCOME'
        AND UPPER(status) = 'CONFIRMED'
      GROUP BY currency
    `).all();

    const withdrawals = await db.prepare(`
      SELECT currency, SUM(amount) AS total
      FROM withdrawal_requests
      WHERE UPPER(status) = 'PAID'
      GROUP BY currency
    `).all();

    const pending = await db.prepare(`
      SELECT currency, SUM(amount) AS total
      FROM withdrawal_requests
      WHERE UPPER(status) IN ('PENDING', 'APPROVED')
      GROUP BY currency
    `).all();

    return json({
      success: true,
      appVersion: APP_VERSION,
      totalQuestions: Number(stats?.total || 0),
      revenueByCurrency: income.results || [],
      withdrawnByCurrency: withdrawals.results || [],
      pendingWithdrawalsByCurrency: pending.results || []
    }, 200, request);

  } catch (error) {
    console.error("ADMIN SUMMARY ERROR:", error.message);

    return json({
      success: false,
      error: "Could not load admin summary."
    }, 500, request);
  }
}


// =====================================================
// 36. HEALTH CHECK
// =====================================================

async function healthCheck(request) {
  return json({
    success: true,
    app: "URUMURI AI",
    version: APP_VERSION,
    model: GEMINI_MODEL,
    status: "ONLINE",
    timestamp: new Date().toISOString()
  }, 200, request);
}


// =====================================================
// 37. MAIN ROUTER
// =====================================================

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(
        request.headers.get("Origin")
      )
    });
  }

  if (method === "GET" && path === "/") {
    return json({
      success: true,
      message: "Urumuri AI Worker is running.",
      version: APP_VERSION
    }, 200, request);
  }

  if (method === "GET" && path === "/health") {
    return healthCheck(request);
  }

  // Public AI chat
  if (
    method === "POST" &&
    path === "/chat"
  ) {
    return handleAIChat(request, env);
  }

  // Public advertising registration
  if (
    method === "POST" &&
    path === "/advertising/register"
  ) {
    return registerAdvertiser(request, env);
  }

  // Public BONOMA registration
  if (
    method === "POST" &&
    path === "/bonoma/request"
  ) {
    return createBonomaRequest(request, env);
  }

  // Public sponsor registration
  if (
    method === "POST" &&
    path === "/sponsors/register"
  ) {
    return registerSponsor(request, env);
  }

  // Public enabled services
  if (
    method === "GET" &&
    path === "/services"
  ) {
    return getPublicServices(request, env);
  }

  // Admin statistics
  if (
    method === "GET" &&
    path === "/admin/stats"
  ) {
    return getAdminStats(request, env);
  }

  // Admin records
  if (
    method === "GET" &&
    path === "/admin/records"
  ) {
    return getAdminRecords(request, env);
  }

  // Admin Treasury
  if (
    method === "GET" &&
    path === "/admin/treasury"
  ) {
    return getTreasuryReport(request, env);
  }

  // Admin audit history
  if (
    method === "GET" &&
    path === "/admin/audit"
  ) {
    return getAuditLogs(request, env);
  }

  // Admin withdrawals
  if (
    method === "GET" &&
    path === "/admin/withdrawals"
  ) {
    return listWithdrawals(request, env);
  }

  if (
    method === "POST" &&
    path === "/admin/withdrawal/create"
  ) {
    return createWithdrawal(request, env);
  }

  if (
    method === "POST" &&
    path === "/admin/withdrawal/update"
  ) {
    return updateWithdrawal(request, env);
  }

  // Admin payment verification
  if (
    method === "POST" &&
    path === "/admin/payment/verify"
  ) {
    return verifyIncomePayment(request, env);
  }

  // Admin services
  if (
    method === "GET" &&
    path === "/admin/services"
  ) {
    return getAdminServices(request, env);
  }

  if (
    method === "POST" &&
    path === "/admin/services/save"
  ) {
    return saveAdminService(request, env);
  }

  if (
    method === "POST" &&
    path === "/admin/services/status"
  ) {
    return setAdminServiceStatus(request, env);
  }

  // Admin summary
  if (
    method === "GET" &&
    path === "/admin/summary"
  ) {
    return getAdminSummary(request, env);
  }

  return json({
    success: false,
    error: "Endpoint not found."
  }, 404, request);
}


// =====================================================
// 38. CLOUDFLARE WORKER ENTRY POINT
// =====================================================

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env);

    } catch (error) {
      console.error(
        "URUMURI WORKER FATAL ERROR:",
        error.message
      );

      return json({
        success: false,
        error: "Urumuri AI server error.",
        version: APP_VERSION
      }, 500, request);
    }
  }
};


// =====================================================
// ☀️ END OF URUMURI AI WORKER VERSION 3.4.0
// =====================================================
        
