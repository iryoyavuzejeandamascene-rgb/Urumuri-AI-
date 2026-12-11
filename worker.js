
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.3.3 - FINAL CORRECTED EDITION
// PART 1 OF 4
// HELPERS + DATABASE + ADMIN SECURITY + AUDIT
// =====================================================

const APP_VERSION = "3.3.3";
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const APP_ORIGIN =
  "https://iryoyavuzejeandamascene-rgb.github.io";

const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, X-Admin-Password",
  "Content-Type": "application/json; charset=utf-8"
};

// =====================================================
// 1. GENERAL HELPERS
// =====================================================


function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}


function makeReference(prefix = "ref") {
  return (
    prefix +
    Date.now().toString(36) +
    crypto.randomUUID().replace(/-/g, "").slice(0, 12)
  );
}

function cleanText(value, max = 500) {
  if (value === undefined || value === null) {
    return "";
  }

  return String(value).trim().slice(0, max);
}

function validAmount(value) {
  const amount = Number(value);

  return Number.isFinite(amount) && amount > 0
    ? amount
    : 0;
}

function normalizeCurrency(value) {
  const currency = cleanText(
    value || "RWF",
    5
  ).toUpperCase();

  if (!["RWF", "USD"].includes(currency)) {
    return null;
  }

  return currency;
}

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

async function readJson(request) {
  try {
    const body = await request.json();

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return null;
    }

    return body;
  } catch {
    return null;
  }
}

function getAdminPassword(request, body) {
  const headerPassword =
    request.headers.get("X-Admin-Password");

  const authorization =
    request.headers.get("Authorization") || "";

  const bearer = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  return (
    headerPassword ||
    bearer ||
    cleanText(body?.adminPassword, 300) ||
    cleanText(body?.password, 300)
  );
}

// =====================================================
// 2. DATABASE ACCESS
// =====================================================

function getDB(env) {
  const db = env.URUMURI_DB || env.DB;

  if (!db) {
    throw new Error(
      "D1 database binding URUMURI_DB is missing."
    );
  }

  return db;
}

async function tableExists(db, tableName) {
  const result = await db.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
      AND name = ?
  `).bind(tableName).first();

  return !!result;
}

async function getColumns(db, tableName) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tableName)) {
    throw new Error("Invalid database table name.");
  }

  const result = await db
    .prepare(`PRAGMA table_info("${tableName}")`)
    .all();

  return new Set(
    (result.results || []).map(
      column => column.name
    )
  );
}

async function ensureColumn(
  db,
  tableName,
  columnName,
  definition
) {
  if (
    !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tableName) ||
    !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(columnName)
  ) {
    throw new Error("Invalid database identifier.");
  }

  const columns = await getColumns(db, tableName);

  if (columns.has(columnName)) {
    return;
  }

  await db.prepare(
    `ALTER TABLE "${tableName}" ADD COLUMN "${columnName}" ${definition}`
  ).run();
}

async function ensureTable(
  db,
  tableName,
  createSQL
) {
  if (!(await tableExists(db, tableName))) {
    await db.prepare(createSQL).run();
  }
}

// =====================================================
// 3. SAFE UNIQUE INDEX
// =====================================================

async function ensureUniqueIndex(
  db,
  indexName,
  tableName,
  columnName
) {
  const safeNames = [
    indexName,
    tableName,
    columnName
  ];

  for (const name of safeNames) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
      throw new Error("Invalid index identifier.");
    }
  }

  const duplicate = await db.prepare(`
    SELECT "${columnName}" AS duplicate_value
    FROM "${tableName}"
    WHERE "${columnName}" IS NOT NULL
      AND TRIM("${columnName}") != ''
    GROUP BY "${columnName}"
    HAVING COUNT(*) > 1
    LIMIT 1
  `).first();

  if (duplicate) {
    console.warn(
      "Unique index skipped because duplicate values exist:",
      tableName,
      columnName
    );
    return;
  }

  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS "${indexName}"
    ON "${tableName}"("${columnName}")
  `).run();
}

// -----------------------------------------------------
// COMPOSITE UNIQUE INDEX
// Prevents duplicate Treasury income/expense records.
// -----------------------------------------------------

async function ensureCompositeUniqueIndex(
  db,
  indexName,
  tableName,
  columnNames
) {
  const identifiers = [
    indexName,
    tableName,
    ...columnNames
  ];

  for (const name of identifiers) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
      throw new Error("Invalid composite index identifier.");
    }
  }

  if (!Array.isArray(columnNames) || columnNames.length < 2) {
    throw new Error("Invalid composite index columns.");
  }

  const columns = await getColumns(db, tableName);

  if (!columnNames.every(name => columns.has(name))) {
    console.warn(
      "Composite index skipped because a column is missing:",
      tableName
    );
    return;
  }

  const groupColumns = columnNames
    .map(name => `"${name}"`)
    .join(", ");

  const duplicate = await db.prepare(`
    SELECT ${groupColumns}
    FROM "${tableName}"
    GROUP BY ${groupColumns}
    HAVING COUNT(*) > 1
    LIMIT 1
  `).first();

  if (duplicate) {
    console.warn(
      "Composite unique index skipped because duplicate records exist:",
      tableName
    );
    return;
  }

  await db.prepare(`
    CREATE UNIQUE INDEX IF NOT EXISTS "${indexName}"
    ON "${tableName}"(${groupColumns})
  `).run();
}

// =====================================================
// 4. SAFE DATABASE INITIALIZATION
// =====================================================

async function ensureDatabaseReady(db) {

  // ---------------------------------------------------
  // USAGE LOGS
  // ---------------------------------------------------

  await ensureTable(db, "usage_logs", `
    CREATE TABLE usage_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const usageColumns = {
    category: "TEXT",
    reference: "TEXT",
    question: "TEXT",
    created_at: "TEXT"
  };

  for (const [name, definition] of Object.entries(
    usageColumns
  )) {
    await ensureColumn(
      db, "usage_logs", name, definition
    );
  }

  // ---------------------------------------------------
  // DAILY STATS
  // ---------------------------------------------------

  await ensureTable(db, "daily_stats", `
    CREATE TABLE daily_stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stat_date TEXT UNIQUE,
      total_requests INTEGER DEFAULT 0
    )
  `);

  await ensureColumn(
    db,
    "daily_stats",
    "stat_date",
    "TEXT"
  );

  await ensureColumn(
    db,
    "daily_stats",
    "total_requests",
    "INTEGER DEFAULT 0"
  );

  // ---------------------------------------------------
  // ADVERTISERS
  // ---------------------------------------------------

  await ensureTable(db, "advertisers", `
    CREATE TABLE advertisers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      owner_name TEXT,
      business TEXT,
      business_name TEXT,
      contact TEXT,
      phone TEXT,
      email TEXT,
      country TEXT,
      currency TEXT DEFAULT 'RWF',
      advert_type TEXT,
      duration_days INTEGER DEFAULT 1,
      days INTEGER DEFAULT 1,
      price REAL DEFAULT 0,
      amount REAL DEFAULT 0,
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )
  `);

  const advertiserColumns = {
    reference: "TEXT",
    owner_name: "TEXT",
    business: "TEXT",
    business_name: "TEXT",
    contact: "TEXT",
    phone: "TEXT",
    email: "TEXT",
    country: "TEXT",
    currency: "TEXT DEFAULT 'RWF'",
    advert_type: "TEXT",
    duration_days: "INTEGER DEFAULT 1",
    days: "INTEGER DEFAULT 1",
    price: "REAL DEFAULT 0",
    amount: "REAL DEFAULT 0",
    status: "TEXT DEFAULT 'PENDING'",
    payment_status: "TEXT DEFAULT 'PENDING'",
    admin_note: "TEXT",
    created_at: "TEXT",
    updated_at: "TEXT"
  };

  for (const [name, definition] of Object.entries(
    advertiserColumns
  )) {
    await ensureColumn(
      db, "advertisers", name, definition
    );
  }

  // ---------------------------------------------------
  // BONOMA
  // ---------------------------------------------------

  await ensureTable(db, "bonoma_requests", `
    CREATE TABLE bonoma_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      user_name TEXT,
      name TEXT,
      contact TEXT,
      requested_content TEXT,
      description TEXT,
      currency TEXT DEFAULT 'RWF',
      price REAL DEFAULT 200,
      amount REAL DEFAULT 200,
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )
  `);

  const bonomaColumns = {
    reference: "TEXT",
    user_name: "TEXT",
    name: "TEXT",
    contact: "TEXT",
    requested_content: "TEXT",
    description: "TEXT",
    currency: "TEXT DEFAULT 'RWF'",
    price: "REAL DEFAULT 200",
    amount: "REAL DEFAULT 200",
    status: "TEXT DEFAULT 'PENDING'",
    payment_status: "TEXT DEFAULT 'PENDING'",
    admin_note: "TEXT",
    created_at: "TEXT",
    updated_at: "TEXT"
  };

  for (const [name, definition] of Object.entries(
    bonomaColumns
  )) {
    await ensureColumn(
      db, "bonoma_requests", name, definition
    );
  }

  // ---------------------------------------------------
  // SPONSORS
  // ---------------------------------------------------

  await ensureTable(db, "sponsors", `
    CREATE TABLE sponsors (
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
      currency TEXT DEFAULT 'RWF',
      amount REAL DEFAULT 0,
      status TEXT DEFAULT 'PENDING',
      payment_status TEXT DEFAULT 'PENDING',
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )
  `);

  const sponsorColumns = {
    reference: "TEXT",
    organization: "TEXT",
    name: "TEXT",
    contact_name: "TEXT",
    owner_name: "TEXT",
    contact: "TEXT",
    phone: "TEXT",
    email: "TEXT",
    description: "TEXT",
    currency: "TEXT DEFAULT 'RWF'",
    amount: "REAL DEFAULT 0",
    status: "TEXT DEFAULT 'PENDING'",
    payment_status: "TEXT DEFAULT 'PENDING'",
    admin_note: "TEXT",
    created_at: "TEXT",
    updated_at: "TEXT"
  };

  for (const [name, definition] of Object.entries(
    sponsorColumns
  )) {
    await ensureColumn(
      db, "sponsors", name, definition
    );
  }

  // ---------------------------------------------------
  // TREASURY
  // ---------------------------------------------------

  await ensureTable(db, "treasury_transactions", `
    CREATE TABLE treasury_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      source_type TEXT,
      source_reference TEXT,
      transaction_type TEXT,
      amount REAL DEFAULT 0,
      currency TEXT DEFAULT 'RWF',
      description TEXT,
      status TEXT DEFAULT 'COMPLETED',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const treasuryColumns = {
    reference: "TEXT",
    source_type: "TEXT",
    source_reference: "TEXT",
    transaction_type: "TEXT",
    amount: "REAL DEFAULT 0",
    currency: "TEXT DEFAULT 'RWF'",
    description: "TEXT",
    status: "TEXT DEFAULT 'COMPLETED'",
    created_at: "TEXT"
  };

  for (const [name, definition] of Object.entries(
    treasuryColumns
  )) {
    await ensureColumn(
      db, "treasury_transactions", name, definition
    );
  }

  // ---------------------------------------------------
  // WITHDRAWALS
  // ---------------------------------------------------

  await ensureTable(db, "withdrawal_requests", `
    CREATE TABLE withdrawal_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE,
      account_name TEXT,
      payment_method TEXT,
      account_number TEXT,
      amount REAL DEFAULT 0,
      currency TEXT DEFAULT 'RWF',
      status TEXT DEFAULT 'PENDING',
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    )
  `);

  const withdrawalColumns = {
    reference: "TEXT",
    account_name: "TEXT",
    payment_method: "TEXT",
    account_number: "TEXT",
    amount: "REAL DEFAULT 0",
    currency: "TEXT DEFAULT 'RWF'",
    status: "TEXT DEFAULT 'PENDING'",
    admin_note: "TEXT",
    created_at: "TEXT",
    updated_at: "TEXT"
  };

  for (const [name, definition] of Object.entries(
    withdrawalColumns
  )) {
    await ensureColumn(
      db, "withdrawal_requests", name, definition
    );
  }

  // ---------------------------------------------------
  // AUDIT LOGS
  // ---------------------------------------------------

  await ensureTable(db, "audit_logs", `
    CREATE TABLE audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT,
      reference TEXT,
      details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const auditColumns = {
    action: "TEXT",
    reference: "TEXT",
    details: "TEXT",
    created_at: "TEXT"
  };

  for (const [name, definition] of Object.entries(
    auditColumns
  )) {
    await ensureColumn(
      db, "audit_logs", name, definition
    );
  }

  // ---------------------------------------------------
  // UNIQUE INDEXES
  // ---------------------------------------------------

  await ensureUniqueIndex(
    db,
    "idx_advertisers_reference",
    "advertisers",
    "reference"
  );

  await ensureUniqueIndex(
    db,
    "idx_bonoma_reference",
    "bonoma_requests",
    "reference"
  );

  await ensureUniqueIndex(
    db,
    "idx_sponsors_reference",
    "sponsors",
    "reference"
  );

  await ensureUniqueIndex(
    db,
    "idx_treasury_reference",
    "treasury_transactions",
    "reference"
  );

  await ensureUniqueIndex(
    db,
    "idx_withdrawal_reference",
    "withdrawal_requests",
    "reference"
  );

  // Prevent duplicate income/expense for same source.
  await ensureCompositeUniqueIndex(
    db,
    "idx_treasury_source_transaction",
    "treasury_transactions",
    [
      "source_type",
      "source_reference",
      "transaction_type"
    ]
  );
}

// =====================================================
// 5. SAFE INSERT
// =====================================================

async function insertCompatible(
  db,
  tableName,
  values
) {
  const allowedTables = [
    "usage_logs",
    "advertisers",
    "bonoma_requests",
    "sponsors",
    "treasury_transactions",
    "withdrawal_requests",
    "audit_logs"
  ];

  if (!allowedTables.includes(tableName)) {
    throw new Error(
      "Invalid insert table: " + tableName
    );
  }

  const columns = await getColumns(db, tableName);

  const entries = Object.entries(values).filter(
    ([key, value]) =>
      columns.has(key) &&
      key !== "id" &&
      value !== undefined
  );

  if (!entries.length) {
    throw new Error(
      "No compatible columns found for " + tableName
    );
  }

  const names = entries
    .map(([key]) => `"${key}"`)
    .join(", ");

  const placeholders = entries
    .map(() => "?")
    .join(", ");

  const params = entries.map(
    ([, value]) => value
  );

  const result = await db.prepare(
    `INSERT INTO "${tableName}" (${names}) VALUES (${placeholders})`
  ).bind(...params).run();

  return result.meta?.last_row_id || null;
}

// =====================================================
// 6. ADMIN AUTHENTICATION
// IMPORTANT:
// requireAdmin returns null when authorized.
// It returns a Response when unauthorized.
// =====================================================

async function requireAdmin(
  request,
  env,
  body = null
) {
  const configuredPassword = env.ADMIN_PASSWORD;

  if (!configuredPassword) {
    return json({
      success: false,
      error: "Admin password is not configured."
    }, 503);
  }

  const suppliedPassword = getAdminPassword(
    request,
    body
  );

  if (!suppliedPassword) {
    return json({
      success: false,
      error: "Admin authentication required."
    }, 401);
  }

  const encoder = new TextEncoder();

  const expected = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(String(configuredPassword))
  );

  const supplied = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(String(suppliedPassword))
  );

  const a = new Uint8Array(expected);
  const b = new Uint8Array(supplied);

  let difference = 0;

  for (let i = 0; i < a.length; i++) {
    difference |= a[i] ^ b[i];
  }

  if (difference !== 0) {
    return json({
      success: false,
      error: "Incorrect admin password."
    }, 403);
  }

  return null;
}

// =====================================================
// 7. AUDIT LOG
// =====================================================

async function writeAudit(
  db,
  action,
  reference = "",
  details = ""
) {
  try {
    await insertCompatible(db, "audit_logs", {
      action: cleanText(action, 100),
      reference: cleanText(reference, 150),
      details: cleanText(details, 2000),
      created_at: new Date().toISOString()
    });

  } catch (error) {
    console.error(
      "AUDIT LOG ERROR:",
      error.message
    );
  }
}

// =====================================================
// END OF PART 1 OF 4
// =====================================================

// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.3.3 - FINAL CORRECTED EDITION
// PART 2 OF 4
// GEMINI AI + USAGE + ADVERTISING + BONOMA + SPONSORS
// =====================================================


// =====================================================
// 8. CATEGORY NORMALIZATION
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

  return "Rusange";
}

// =====================================================
// 8.5 LANGUAGE NORMALIZATION
// =====================================================

function normalizeLanguage(value) {
  const language = cleanText(value, 30)
    .toLowerCase();

  const allowedLanguages = {
    rw: "Kinyarwanda",
    en: "English",
    fr: "French",
    sw: "Kiswahili",
    ar: "Arabic",

    kinyarwanda: "Kinyarwanda",
    english: "English",
    français: "French",
    french: "French",
    kiswahili: "Kiswahili",
    swahili: "Kiswahili",
    arabic: "Arabic",
    العربية: "Arabic"
  };

  return allowedLanguages[language] || "Kinyarwanda";
}


// =====================================================
// 9. RECORD USAGE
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
      total_requests = daily_stats.total_requests + 1
  `).run();

  return reference;
}


// =====================================================
// 10. GEMINI AI CHAT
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

Ibyiciro byawe ni:
- EDUCATION: uburezi n'ubumenyi.
- UBUCURUZI: ubucuruzi n'iterambere.
- UBUVUZI: amakuru rusange ajyanye n'ubuzima.

Icyiciro cy'ikibazo: ${safeCategory}

URURIMI RUGOMBA GUKORESHWA:
${safeLanguage}

Amabwiriza y'ururimi:
- Subiza mu rurimi rwatoranyijwe na nyir'ikibazo.
- Ntuhindure ururimi keretse abigusabye.
- Koresha imvugo isobanutse kandi yoroshye.
- Mu Kiswahili, subiza mu Kiswahili.
- Mu Gifaransa, subiza mu Gifaransa.
- Mu Cyongereza, subiza mu Cyongereza.
- Mu Kinyarwanda, subiza mu Kinyarwanda.
- Mu Cyarabu, subiza mu Cyarabu.

Mu bibazo by'ubuvuzi, tanga amakuru rusange kandi
ugaragaze igihe umuntu agomba kugana inzobere.

Ntuhimbe amakuru utazi.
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
      "GEMINI INVALID JSON RESPONSE:",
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
      result?.error?.message || "Unknown API error."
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
// 11. PUBLIC AI CHAT HANDLER
// =====================================================

async function handleAIChat(request, env) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400);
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
    }, 400);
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
        "Gemini returned an empty or invalid answer."
      );
    }

    // Usage logging must not break a successful AI answer.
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
    });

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
    }, 502);
  }
}



// =====================================================
// 12. ADVERTISING PRICES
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
// 13. ADVERTISER REGISTRATION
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
    }, 400);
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

  if (!ownerName || !phone || !business || !country) {
    return json({
      success: false,
      error: "Uzuza amakuru yose asabwa."
    }, 400);
  }

  const pricing = getAdvertisingPrice(
    country,
    duration
  );

  if (!pricing) {
    return json({
      success: false,
      error: "Advertising duration is invalid."
    }, 400);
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
    });

  } catch (error) {
    console.error(
      "ADVERTISER REGISTRATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Kwamamaza ntibyashoboye kwandikwa."
    }, 500);
  }
}


// =====================================================
// 14. BONOMA / PREMIUM ACCESS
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
    }, 400);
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
    }, 400);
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
    });

  } catch (error) {
    console.error(
      "BONOMA REQUEST ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "BONOMA request ntiyashoboye kwandikwa."
    }, 500);
  }
}


// =====================================================
// 15. SPONSOR REGISTRATION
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
    }, 400);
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
    }, 400);
  }

  if (amount > 1000000000) {
    return json({
      success: false,
      error: "Amafaranga arenze umubare wemerewe."
    }, 400);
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
    });

  } catch (error) {
    console.error(
      "SPONSOR REGISTRATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Sponsor registration ntiyashoboye kwandikwa."
    }, 500);
  }
}


// =====================================================
// END OF PART 2 OF 4
// =====================================================

// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.3.4
// PART 3 OF 4
// TREASURY + PAYMENT VERIFICATION + WITHDRAWALS
// =====================================================


// =====================================================
// 16. PAYMENT SOURCE TABLES
// =====================================================

const PAYMENT_SOURCE_TABLES = {
  ADVERTISING: "advertisers",
  BONOMA: "bonoma_requests",
  SPONSOR: "sponsors"
};


// =====================================================
// 17. GET PAYMENT SOURCE
// =====================================================

async function getByReference(
  db,
  sourceType,
  reference
) {
  const tableName =
    PAYMENT_SOURCE_TABLES[sourceType];

  if (!tableName) {
    throw new Error("Invalid payment source.");
  }

  return await db.prepare(`
    SELECT *
    FROM "${tableName}"
    WHERE reference = ?
    LIMIT 1
  `).bind(reference).first();
}


// =====================================================
// 18. UPDATE PAYMENT SOURCE
// =====================================================

async function updateByReference(
  db,
  sourceType,
  reference,
  status,
  adminNote = ""
) {
  const tableName =
    PAYMENT_SOURCE_TABLES[sourceType];

  if (!tableName) {
    throw new Error("Invalid payment source.");
  }

  const result = await db.prepare(`
    UPDATE "${tableName}"
    SET
      status = ?,
      payment_status = ?,
      admin_note = ?,
      updated_at = ?
    WHERE reference = ?
  `).bind(
    status,
    status,
    cleanText(adminNote, 1000),
    new Date().toISOString(),
    reference
  ).run();

  return result.meta?.changes || 0;
}


// =====================================================
// 19. TREASURY TOTALS
// =====================================================

async function getTreasuryTotals(
  db,
  currency
) {
  const safeCurrency = normalizeCurrency(currency);

  if (!safeCurrency) {
    throw new Error("Invalid treasury currency.");
  }

  const result = await db.prepare(`
    SELECT
      COALESCE((
        SELECT SUM(amount)
        FROM treasury_transactions
        WHERE transaction_type = 'INCOME'
          AND status = 'COMPLETED'
          AND currency = ?
      ), 0) AS total_income,

      COALESCE((
        SELECT SUM(amount)
        FROM treasury_transactions
        WHERE transaction_type = 'EXPENSE'
          AND status = 'COMPLETED'
          AND currency = ?
      ), 0) AS total_expenses,

      COALESCE((
        SELECT SUM(amount)
        FROM withdrawal_requests
        WHERE status = 'APPROVED'
          AND currency = ?
      ), 0) AS reserved_amount
  `).bind(
    safeCurrency,
    safeCurrency,
    safeCurrency
  ).first();

  const totalIncome = Number(
    result?.total_income || 0
  );

  const totalExpenses = Number(
    result?.total_expenses || 0
  );

  const reservedAmount = Number(
    result?.reserved_amount || 0
  );

  return {
    currency: safeCurrency,
    totalIncome,
    totalExpenses,
    reservedAmount,
    availableBalance:
      totalIncome - totalExpenses - reservedAmount
  };
}


// =====================================================
// 20. TREASURY SUMMARY
// =====================================================

async function getTreasurySummary(db) {
  const balances = {};

  for (const currency of ["RWF", "USD"]) {
    balances[currency] =
      await getTreasuryTotals(db, currency);
  }

  const paidWithdrawals = await db.prepare(`
    SELECT
      currency,
      COALESCE(SUM(amount), 0) AS total
    FROM withdrawal_requests
    WHERE status = 'PAID'
    GROUP BY currency
  `).all();

  const pendingWithdrawals = await db.prepare(`
    SELECT
      currency,
      COALESCE(SUM(amount), 0) AS total
    FROM withdrawal_requests
    WHERE status IN ('PENDING', 'APPROVED')
    GROUP BY currency
  `).all();

  return {
    success: true,
    balances,
    paidWithdrawals:
      paidWithdrawals.results || [],
    pendingWithdrawals:
      pendingWithdrawals.results || []
  };
}


// =====================================================
// 21. VERIFY INCOME PAYMENT
// Uses D1 batch for related database operations.
// =====================================================

async function verifyIncomePayment(
  request,
  env
) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400);
  }

  const authError = await requireAdmin(
    request,
    env,
    body
  );

  if (authError) {
    return authError;
  }

  const sourceType = cleanText(
    body.sourceType ||
    body.source_type,
    30
  ).toUpperCase();

  const reference = cleanText(
    body.reference,
    150
  );

  const adminNote = cleanText(
    body.adminNote ||
    body.note,
    1000
  );

  const tableName =
    PAYMENT_SOURCE_TABLES[sourceType];

  if (!tableName || !reference) {
    return json({
      success: false,
      error: "Invalid payment source or reference."
    }, 400);
  }

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    const source = await getByReference(
      db,
      sourceType,
      reference
    );

    if (!source) {
      return json({
        success: false,
        error: "Payment record not found."
      }, 404);
    }

    if (
      source.status === "PAID" ||
      source.payment_status === "PAID"
    ) {
      return json({
        success: false,
        error: "This payment has already been confirmed."
      }, 409);
    }

    if (
      source.status !== "PENDING" ||
      source.payment_status !== "PENDING"
    ) {
      return json({
        success: false,
        error: "Only pending payments can be verified."
      }, 409);
    }

    const amount = validAmount(
      source.amount || source.price
    );

    const currency = normalizeCurrency(
      source.currency || "RWF"
    );

    if (!amount || !currency) {
      return json({
        success: false,
        error: "Invalid payment amount or currency."
      }, 400);
    }

    // Do not create another income record if a record
    // for this source already exists.
    const existing = await db.prepare(`
      SELECT *
      FROM treasury_transactions
      WHERE source_type = ?
        AND source_reference = ?
        AND transaction_type = 'INCOME'
      LIMIT 1
    `).bind(
      sourceType,
      reference
    ).first();

    if (existing) {
      const exactMatch =
        existing.status === "COMPLETED" &&
        Number(existing.amount) === amount &&
        existing.currency === currency;

      if (!exactMatch) {
        return json({
          success: false,
          error:
            "A Treasury income record already exists but does not match this payment. Manual review is required."
        }, 409);
      }
    }

    const transactionReference =
      makeReference("TRX-");

    const now = new Date().toISOString();

    const description =
      "Verified " + sourceType +
      " payment: " + reference;

    // Batch:
    // 1. Add income only if no matching source income exists.
    // 2. Mark source PAID only if exact completed income exists.
    //
    // D1 batch groups these SQL statements in a transaction.
    const statements = [
      db.prepare(`
        INSERT INTO treasury_transactions (
          reference,
          source_type,
          source_reference,
          transaction_type,
          amount,
          currency,
          description,
          status,
          created_at
        )
        SELECT
          ?, ?, ?, 'INCOME', ?, ?, ?,
          'COMPLETED', ?
        WHERE EXISTS (
          SELECT 1
          FROM "${tableName}"
          WHERE reference = ?
            AND status = 'PENDING'
            AND payment_status = 'PENDING'
            AND amount = ?
            AND currency = ?
        )
        AND NOT EXISTS (
          SELECT 1
          FROM treasury_transactions
          WHERE source_type = ?
            AND source_reference = ?
            AND transaction_type = 'INCOME'
        )
      `).bind(
        transactionReference,
        sourceType,
        reference,
        amount,
        currency,
        description,
        now,
        reference,
        amount,
        currency,
        sourceType,
        reference
      ),

      db.prepare(`
        UPDATE "${tableName}"
        SET
          status = 'PAID',
          payment_status = 'PAID',
          admin_note = ?,
          updated_at = ?
        WHERE reference = ?
          AND status = 'PENDING'
          AND payment_status = 'PENDING'
          AND amount = ?
          AND currency = ?
          AND EXISTS (
            SELECT 1
            FROM treasury_transactions
            WHERE source_type = ?
              AND source_reference = ?
              AND transaction_type = 'INCOME'
              AND status = 'COMPLETED'
              AND amount = ?
              AND currency = ?
          )
      `).bind(
        adminNote,
        now,
        reference,
        amount,
        currency,
        sourceType,
        reference,
        amount,
        currency
      )
    ];

    await db.batch(statements);

    // Verify the final state instead of assuming success.
    const finalSource = await getByReference(
      db,
      sourceType,
      reference
    );

    const finalIncome = await db.prepare(`
      SELECT *
      FROM treasury_transactions
      WHERE source_type = ?
        AND source_reference = ?
        AND transaction_type = 'INCOME'
        AND status = 'COMPLETED'
        AND amount = ?
        AND currency = ?
      LIMIT 1
    `).bind(
      sourceType,
      reference,
      amount,
      currency
    ).first();

    if (
      finalSource?.status !== "PAID" ||
      finalSource?.payment_status !== "PAID" ||
      !finalIncome
    ) {
      return json({
        success: false,
        error:
          "Payment was not fully confirmed. Check the source and Treasury records before retrying."
      }, 409);
    }

    await writeAudit(
      db,
      "PAYMENT_VERIFIED",
      reference,
      sourceType + " | " +
      amount + " " + currency
    );

    return json({
      success: true,
      message: "Payment verified and recorded in Treasury.",
      reference,
      sourceType,
      amount,
      currency,
      status: "PAID"
    });

  } catch (error) {
    console.error(
      "PAYMENT VERIFICATION ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Payment verification failed."
    }, 500);
  }
}


// =====================================================
// 22. CREATE WITHDRAWAL REQUEST
// =====================================================

async function createWithdrawal(
  request,
  env
) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400);
  }

  const authError = await requireAdmin(
    request,
    env,
    body
  );

  if (authError) {
    return authError;
  }

  const accountName = cleanText(
    body.accountName ||
    body.account_name ||
    body.name,
    120
  );

  const paymentMethod = cleanText(
    body.paymentMethod ||
    body.payment_method ||
    body.method,
    40
  ).toUpperCase();

  const phone = cleanText(
    body.phone,
    50
  );

  const account = cleanText(
    body.accountNumber ||
    body.account_number ||
    body.account,
    100
  );

  const amount = validAmount(body.amount);

  const currency = normalizeCurrency(
    body.currency || "RWF"
  );

  const allowedMethods = [
    "MTN_MOMO",
    "AIRTEL_MONEY",
    "BANK"
  ];

  if (
    !accountName ||
    !allowedMethods.includes(paymentMethod) ||
    !amount ||
    !currency
  ) {
    return json({
      success: false,
      error: "Withdrawal details are incomplete or invalid."
    }, 400);
  }

  let accountNumber = "";

  if (
    paymentMethod === "MTN_MOMO" ||
    paymentMethod === "AIRTEL_MONEY"
  ) {
    accountNumber = phone || account;

    if (!accountNumber) {
      return json({
        success: false,
        error: "Mobile money phone number is required."
      }, 400);
    }
  } else {
    accountNumber = account;

    if (!accountNumber) {
      return json({
        success: false,
        error: "Bank account number is required."
      }, 400);
    }
  }

  if (amount > 1000000000) {
    return json({
      success: false,
      error: "Withdrawal amount is too large."
    }, 400);
  }

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    const reference = makeReference("WD-");

    // This is an early check for a helpful message.
    // The final authoritative balance check occurs
    // atomically when the withdrawal is APPROVED.
    const balance = await getTreasuryTotals(
      db,
      currency
    );

    if (amount > balance.availableBalance) {
      return json({
        success: false,
        error: "Insufficient available Treasury balance.",
        availableBalance: balance.availableBalance,
        currency
      }, 400);
    }

    await insertCompatible(
      db,
      "withdrawal_requests",
      {
        reference,
        account_name: accountName,
        payment_method: paymentMethod,
        account_number: accountNumber,
        amount,
        currency,
        status: "PENDING",
        admin_note: "",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    );

    await writeAudit(
      db,
      "WITHDRAWAL_REQUESTED",
      reference,
      amount + " " + currency +
      " | " + paymentMethod
    );

    return json({
      success: true,
      message: "Withdrawal request created.",
      reference,
      amount,
      currency,
      status: "PENDING"
    });

  } catch (error) {
    console.error(
      "CREATE WITHDRAWAL ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Withdrawal request failed."
    }, 500);
  }
}


// =====================================================
// 23. UPDATE WITHDRAWAL STATUS
// =====================================================

async function updateWithdrawal(
  request,
  env
) {
  const body = await readJson(request);

  if (!body) {
    return json({
      success: false,
      error: "Invalid JSON request."
    }, 400);
  }

  const authError = await requireAdmin(
    request,
    env,
    body
  );

  if (authError) {
    return authError;
  }

  const reference = cleanText(
    body.reference,
    150
  );

  const newStatus = cleanText(
    body.status,
    30
  ).toUpperCase();

  const adminNote = cleanText(
    body.adminNote ||
    body.note,
    1000
  );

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
    }, 400);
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
      }, 404);
    }

    const amount = validAmount(withdrawal.amount);

    const currency = normalizeCurrency(
      withdrawal.currency
    );

    if (!amount || !currency) {
      return json({
        success: false,
        error: "Withdrawal amount or currency is invalid."
      }, 400);
    }

    // -------------------------------------------------
    // APPROVE WITHDRAWAL
    // Atomic balance check and status update.
    // -------------------------------------------------

    if (newStatus === "APPROVED") {
      if (withdrawal.status !== "PENDING") {
        return json({
          success: false,
          error: "Only pending withdrawals can be approved."
        }, 409);
      }

      const now = new Date().toISOString();

      // This single UPDATE is the authoritative check.
      // Two simultaneous approvals cannot both reserve
      // the same available balance.
      const result = await db.prepare(`
        UPDATE withdrawal_requests
        SET
          status = 'APPROVED',
          admin_note = ?,
          updated_at = ?
        WHERE reference = ?
          AND status = 'PENDING'
          AND amount > 0
          AND currency = ?
          AND amount <= (
            COALESCE((
              SELECT SUM(amount)
              FROM treasury_transactions
              WHERE transaction_type = 'INCOME'
                AND status = 'COMPLETED'
                AND currency = ?
            ), 0)
            -
            COALESCE((
              SELECT SUM(amount)
              FROM treasury_transactions
              WHERE transaction_type = 'EXPENSE'
                AND status = 'COMPLETED'
                AND currency = ?
            ), 0)
            -
            COALESCE((
              SELECT SUM(amount)
              FROM withdrawal_requests
              WHERE status = 'APPROVED'
                AND currency = ?
            ), 0)
          )
      `).bind(
        adminNote,
        now,
        reference,
        currency,
        currency,
        currency,
        currency
      ).run();

      if ((result.meta?.changes || 0) !== 1) {
        const latest = await db.prepare(`
          SELECT status
          FROM withdrawal_requests
          WHERE reference = ?
          LIMIT 1
        `).bind(reference).first();

        const balance = await getTreasuryTotals(
          db,
          currency
        );

        if (!latest) {
          return json({
            success: false,
            error: "Withdrawal request not found."
          }, 404);
        }

        if (latest.status !== "PENDING") {
          return json({
            success: false,
            error:
              "Withdrawal status changed. Refresh and retry.",
            currentStatus: latest.status
          }, 409);
        }

        return json({
          success: false,
          error: "Insufficient available Treasury balance.",
          availableBalance: balance.availableBalance,
          currency
        }, 400);
      }

      await writeAudit(
        db,
        "WITHDRAWAL_APPROVED",
        reference,
        amount + " " + currency
      );

      return json({
        success: true,
        reference,
        status: "APPROVED",
        amount,
        currency
      });
    }

    // -------------------------------------------------
    // REJECT WITHDRAWAL
    // -------------------------------------------------

    if (newStatus === "REJECTED") {
      if (
        withdrawal.status !== "PENDING" &&
        withdrawal.status !== "APPROVED"
      ) {
        return json({
          success: false,
          error: "This withdrawal cannot be rejected."
        }, 409);
      }

      const result = await db.prepare(`
        UPDATE withdrawal_requests
        SET
          status = 'REJECTED',
          admin_note = ?,
          updated_at = ?
        WHERE reference = ?
          AND status IN ('PENDING', 'APPROVED')
      `).bind(
        adminNote,
        new Date().toISOString(),
        reference
      ).run();

      if ((result.meta?.changes || 0) !== 1) {
        return json({
          success: false,
          error: "Withdrawal status changed. Refresh and retry."
        }, 409);
      }

      await writeAudit(
        db,
        "WITHDRAWAL_REJECTED",
        reference,
        adminNote
      );

      return json({
        success: true,
        reference,
        status: "REJECTED"
      });
    }

    // -------------------------------------------------
    // MARK WITHDRAWAL AS PAID
    // Insert expense and update status in one D1 batch.
    // -------------------------------------------------

    if (withdrawal.status !== "APPROVED") {
     return json({
        success: false,
        error: "Only approved withdrawals can be marked paid."
      }, 409);
    }

    const expenseReference = makeReference("EXP-");
    const now = new Date().toISOString();

    const statements = [
      db.prepare(`
        INSERT INTO treasury_transactions (
          reference,
          source_type,
          source_reference,
          transaction_type,
          amount,
          currency,
          description,
          status,
          created_at
        )
        SELECT
          ?, 'WITHDRAWAL', ?, 'EXPENSE',
          ?, ?, ?, 'COMPLETED', ?
        WHERE EXISTS (
          SELECT 1
          FROM withdrawal_requests
          WHERE reference = ?
            AND status = 'APPROVED'
            AND amount = ?
            AND currency = ?
        )
        AND NOT EXISTS (
          SELECT 1
          FROM treasury_transactions
          WHERE source_type = 'WITHDRAWAL'
            AND source_reference = ?
            AND transaction_type = 'EXPENSE'
        )
      `).bind(
        expenseReference,
        reference,
        amount,
        currency,
        "Paid withdrawal: " + reference,
        now,
        reference,
        amount,
        currency,
        reference
      ),

      db.prepare(`
        UPDATE withdrawal_requests
        SET
          status = 'PAID',
          admin_note = ?,
          updated_at = ?
        WHERE reference = ?
          AND status = 'APPROVED'
          AND amount = ?
          AND currency = ?
          AND EXISTS (
            SELECT 1
            FROM treasury_transactions
            WHERE source_type = 'WITHDRAWAL'
              AND source_reference = ?
              AND transaction_type = 'EXPENSE'
              AND status = 'COMPLETED'
              AND amount = ?
              AND currency = ?
          )
      `).bind(
        adminNote,
        now,
        reference,
        amount,
        currency,
        reference,
        amount,
        currency
      )
    ];

    await db.batch(statements);

    const finalWithdrawal = await db.prepare(`
      SELECT status
      FROM withdrawal_requests
      WHERE reference = ?
      LIMIT 1
    `).bind(reference).first();
    const finalExpense = await db.prepare(`
      SELECT reference
      FROM treasury_transactions
      WHERE source_type = 'WITHDRAWAL'
        AND source_reference = ?
        AND transaction_type = 'EXPENSE'
        AND status = 'COMPLETED'
        AND amount = ?
        AND currency = ?
      LIMIT 1
    `).bind(
      reference,
      amount,
      currency
    ).first();

    if (
      finalWithdrawal?.status !== "PAID" ||
      !finalExpense
    ) {
      return json({
        success: false,
        error:
          "Withdrawal could not be fully marked paid. Check the Treasury expense record."
      }, 409);
    }

    await writeAudit(
      db,
      "WITHDRAWAL_PAID",reference,
      amount + " " + currency
    );

    return json({
      success: true,
      reference,
      status: "PAID",
      amount,
      currency
    });

  } catch (error) {
    console.error(
      "UPDATE WITHDRAWAL ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Withdrawal update failed."
    }, 500);
  }
}


// =====================================================
// 24. LIST WITHDRAWALS
// =====================================================

async function listWithdrawals(
  request,
  env
) {
  const authError = await requireAdmin(
    request,
    env
  );

  if (authError) {
    return authError;
  }

  try {
    const db = getDB(env);

    await ensureDatabaseReady(db);

    const result = await db.prepare(`
      SELECT *
      FROM withdrawal_requests
      ORDER BY id DESC
      LIMIT 200
    `).all();

    return json({
      success: true,
      withdrawals: result.results || []
    });

  } catch (error) {
    console.error(
      "LIST WITHDRAWALS ERROR:",
      error.message
    );

    return json({
      success: false,
      error: "Could not load withdrawals."
    }, 500);
  }
}


// =====================================================
// END OF PART 3 OF 4
// =====================================================
// =====================================================
// ☀️ URUMURI AI - MASTER CLOUDFLARE WORKER
// VERSION 3.3.3 - FINAL CORRECTED EDITION
// PART 4 OF 4
// ADMIN + REPORTS + AUDIT + ROUTER
// =====================================================


// =====================================================
// 25. SAFE TABLE COUNTS
// =====================================================

async function countTable(db, tableName) {
  const allowedTables = [
    "usage_logs",
    "advertisers",
    "bonoma_requests",
    "sponsors",
    "withdrawal_requests",
    "treasury_transactions"
  ];

  if (!allowedTables.includes(tableName)) {
    throw new Error("Invalid count table.");
  }

  const result = await db.prepare(
    `SELECT COUNT(*) AS total FROM "${tableName}"`
  ).first();

  return Number(result?.total || 0);
}


// =====================================================
// 26. ADMIN STATISTICS
// =====================================================

async function adminStats(db) {
  const totalQuestions = await countTable(
    db,
    "usage_logs"
  );

  const totalAdvertisers = await countTable(
    db,
    "advertisers"
  );

  const totalBonoma = await countTable(
    db,
    "bonoma_requests"
  );

  const totalSponsors = await countTable(
    db,
    "sponsors"
  );

  const totalWithdrawals = await countTable(
    db,
    "withdrawal_requests"
  );

  const paidIncome = await db.prepare(`
    SELECT
      currency,
      COALESCE(SUM(amount), 0) AS total
    FROM treasury_transactions
    WHERE transaction_type = 'INCOME'
      AND status = 'COMPLETED'
    GROUP BY currency
  `).all();

  const treasury = await getTreasurySummary(db);

  return {
    success: true,
    appVersion: APP_VERSION,

    totalQuestions,
    totalAdvertisers,
    totalBonoma,
    totalSponsors,
    totalWithdrawals,

    totalRevenue: paidIncome.results || [],

    treasury
  };
}


// =====================================================
// 27. ADMIN RECORDS
// =====================================================

async function adminRecords(
  db,
  tableName
) {
  const allowedTables = [
    "advertisers",
    "bonoma_requests",
    "sponsors",
    "withdrawal_requests",
    "treasury_transactions"
  ];

  if (!allowedTables.includes(tableName)) {
    throw new Error("Invalid admin records table.");
  }

  const result = await db.prepare(
    `SELECT * FROM "${tableName}" ORDER BY id DESC LIMIT 200`
  ).all();

  return result.results || [];
}


// =====================================================
// 28. FINANCIAL REPORTS
// =====================================================

async function financialReports(db) {
  const totals = await db.prepare(`
    SELECT
      transaction_type,
      currency,
      COALESCE(SUM(amount), 0) AS total,
      COUNT(*) AS transactions
    FROM treasury_transactions
    WHERE status = 'COMPLETED'
    GROUP BY transaction_type, currency
    ORDER BY currency, transaction_type
  `).all();

  const bySource = await db.prepare(`
    SELECT
      source_type,
      transaction_type,
      currency,
      COALESCE(SUM(amount), 0) AS total,
      COUNT(*) AS transactions
    FROM treasury_transactions
    WHERE status = 'COMPLETED'
    GROUP BY source_type, transaction_type, currency
    ORDER BY source_type, currency
  `).all();

  const monthly = await db.prepare(`
    SELECT
      strftime('%Y-%m', created_at) AS month,
      transaction_type,
      currency,
      COALESCE(SUM(amount), 0) AS total,
      COUNT(*) AS transactions
    FROM treasury_transactions
    WHERE status = 'COMPLETED'
    GROUP BY month, transaction_type, currency
    ORDER BY month DESC
    LIMIT 120
  `).all();

  return {
    success: true,
    totals: totals.results || [],
    bySource: bySource.results || [],
    monthly: monthly.results || []
  };
}


// =====================================================
// 29. ADMIN FINANCIAL REPORT
// =====================================================

async function adminFinancialReport(db) {
  const treasury = await getTreasurySummary(db);
  const reports = await financialReports(db);

  return {
    success: true,
    treasury,
    reports
  };
}


// =====================================================
// 30. AUDIT LOGS
// =====================================================

async function getAuditLogs(db) {
  const result = await db.prepare(`
    SELECT *
    FROM audit_logs
    ORDER BY id DESC
    LIMIT 200
  `).all();

  return {
    success: true,
    logs: result.results || []
  };
}


// =====================================================
// 31. ADMIN SUMMARY
// =====================================================

async function adminSummary(db) {
  const stats = await adminStats(db);

  const advertisers = await adminRecords(
    db,
    "advertisers"
  );

  const bonoma = await adminRecords(
    db,
    "bonoma_requests"
  );

  const sponsors = await adminRecords(
    db,
    "sponsors"
  );

  const withdrawals = await adminRecords(
    db,
    "withdrawal_requests"
  );

  const transactions = await adminRecords(
    db,
    "treasury_transactions"
  );

  return {
    success: true,
    appVersion: APP_VERSION,

    stats,

    records: {
      advertisers,
      bonoma,
      sponsors,
      withdrawals,
      transactions
    }
  };
}


// =====================================================
// 32. ADMIN AUTHORIZATION CHECK
// =====================================================

async function adminAuthorization(
  request,
  env
) {
  const body = await readJson(request);

  const authError = await requireAdmin(
    request,
    env,
    body
  );

  if (authError) {
    return authError;
  }

  return json({
    success: true,
    authorized: true,
    message: "Admin authentication successful.",
    appVersion: APP_VERSION
  });
}


// =====================================================
// 33. HEALTH CHECK
// =====================================================

async function healthCheck(env) {
  let databaseStatus = "NOT_CHECKED";

  try {
    const db = getDB(env);

    await db.prepare("SELECT 1 AS ok").first();

    databaseStatus = "CONNECTED";

  } catch (error) {
    console.error(
      "HEALTH CHECK DATABASE ERROR:",
      error.message
    );

    databaseStatus = "ERROR";
  }

  return json({
    success: databaseStatus === "CONNECTED",
    app: "URUMURI AI",
    version: APP_VERSION,
    model: GEMINI_MODEL,
    database: databaseStatus,
    message:
      databaseStatus === "CONNECTED"
        ? "Urumuri AI Worker is running."
        : "Worker is running but database connection failed."
  });
}


// =====================================================
// 34. ADMIN ROUTE AUTHENTICATION
// =====================================================

function isAdminRoute(path) {
  return (
    path === "/admin" ||
    path.startsWith("/admin/")
  );
}


// =====================================================
// 35. MAIN ROUTER
// =====================================================

async function handleRequest(
  request,
  env
) {
  const method = request.method.toUpperCase();

  // ---------------------------------------------------
  // CORS PREFLIGHT
  // ---------------------------------------------------

  if (method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders
    });
  }

  const url = new URL(request.url);

  let path = url.pathname.replace(/\/+$/, "");

  if (!path) {
    path = "/";
  }

  // Support /api/... and direct routes.
  if (path.startsWith("/api/")) {
    path = path.slice(4);
  }

  // ---------------------------------------------------
  // HEALTH
  // ---------------------------------------------------

  if (
    method === "GET" &&
    (path === "/" || path === "/health")
  ) {
    return healthCheck(env);
  }

  // ---------------------------------------------------
  // ADMIN AUTHORIZATION ENDPOINT
  // This endpoint checks the password itself.
  // ---------------------------------------------------

  if (
    method === "POST" &&
    path === "/admin/authorization"
  ) {
    return adminAuthorization(request, env);
  }

  // ---------------------------------------------------
  // PUBLIC ROUTES
  // ---------------------------------------------------

  if (
    method === "POST" &&
    path === "/chat"
  ) {
    return handleAIChat(request, env);
  }

  if (
    method === "POST" &&
    (
      path === "/advertisers" ||
      path === "/advertiser/register"
    )
  ) {
    return registerAdvertiser(request, env);
  }

  if (
    method === "POST" &&
    path === "/bonoma"
  ) {
    return createBonomaRequest(request, env);
  }

  if (
    method === "POST" &&
    path === "/sponsors"
  ) {
    return registerSponsor(request, env);
  }

  // ---------------------------------------------------
  // ADMIN ROUTES
  // ---------------------------------------------------

  if (isAdminRoute(path)) {

    // Read a clone so the original request body remains
    // available to the selected POST handler.
    const authBody =
      method === "POST"
        ? await readJson(request.clone())
        : null;

    const authError = await requireAdmin(
      request,
      env,
      authBody
    );

    if (authError) {
      return authError;
    }

    try {
      const db = getDB(env);

      await ensureDatabaseReady(db);

      // -----------------------------------------------
      // ADMIN SUMMARY
      // -----------------------------------------------

      if (
        method === "GET" &&
        (
          path === "/admin" ||
          path === "/admin/summary"
        )
      ) {
        return json(
          await adminSummary(db)
        );
      }

      // -----------------------------------------------
      // ADMIN STATS
      // -----------------------------------------------

      if (
        method === "GET" &&
        path === "/admin/stats"
      ) {
        return json(
          await adminStats(db)
        );
      }

      // -----------------------------------------------
      // FINANCIAL REPORT
      // -----------------------------------------------

      if (
        method === "GET" &&
        (
          path === "/admin/financial-report" ||
          path === "/admin/reports"
        )
      ) {
        return json(
          await adminFinancialReport(db)
        );
      }

      // -----------------------------------------------
      // TREASURY
      // -----------------------------------------------

      if (
        method === "GET" &&
        path === "/admin/treasury"
      ) {
        return json(
          await getTreasurySummary(db)
        );
      }

      // -----------------------------------------------
      // AUDIT LOGS
      // -----------------------------------------------

      if (
        method === "GET" &&
        path === "/admin/audit"
      ) {
        return json(
          await getAuditLogs(db)
        );
      }

      // -----------------------------------------------
      // WITHDRAWALS LIST
      // -----------------------------------------------

      if (
        method === "GET" &&
        path === "/admin/withdrawals"
      ) {
        return listWithdrawals(request, env);
      }

      // -----------------------------------------------
      // ADMIN RECORD LISTS
      // -----------------------------------------------

      if (method === "GET") {
        const recordRoutes = {
          "/admin/advertisers": "advertisers",
          "/admin/bonoma": "bonoma_requests",
          "/admin/sponsors": "sponsors",
          "/admin/payments": "treasury_transactions"
        };

        const tableName = recordRoutes[path];

        if (tableName) {
          return json({
            success: true,
            records: await adminRecords(
              db,
              tableName
            )
          });
        }
      }

      // -----------------------------------------------
      // VERIFY PAYMENT
      // -----------------------------------------------

      if (
        method === "POST" &&
        path === "/admin/payments/record"
      ) {
        return verifyIncomePayment(
          request,
          env
        );
      }

      // -----------------------------------------------
      // CREATE WITHDRAWAL REQUEST
      // -----------------------------------------------

      if (
        method === "POST" &&
        path === "/admin/withdrawal/request"
      ) {
        return createWithdrawal(
          request,
          env
        );
      }

      // -----------------------------------------------
      // UPDATE WITHDRAWAL STATUS
      // -----------------------------------------------

      if (
        method === "POST" &&
        path === "/admin/withdrawal/status"
      ) {
        return updateWithdrawal(
          request,
          env
        );
      }

      return json({
        success: false,
        error: "Admin endpoint not found.",
        path
      }, 404);

    } catch (error) {
      console.error(
        "ADMIN ROUTER ERROR:",
        error.message
      );

      return json({
        success: false,
        error: "Admin request failed."
      }, 500);
    }
  }

  // ---------------------------------------------------
  // UNKNOWN ROUTE
  // ---------------------------------------------------

  return json({
    success: false,
    error: "Endpoint not found.",
    path
  }, 404);
}


// =====================================================
// 36. CLOUDFLARE WORKER ENTRY POINT
// =====================================================

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(
        request,
        env
      );

    } catch (error) {
      console.error(
        "URUMURI AI WORKER ERROR:",
        error.message
      );

      return json({
        success: false,
        error: "Internal Worker error.",
        appVersion: APP_VERSION
      }, 500);
    }
  }
};


// =====================================================
// ☀️ END OF URUMURI AI MASTER WORKER
// VERSION 3.3.3
// ALL 4 PARTS
// =====================================================
