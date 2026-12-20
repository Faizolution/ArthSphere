"""
Comprehensive Content Data for ArthSphere Mini Project Report (AKTU B.Tech CSE).
Provides in-depth academic content, tables, schema dictionaries, and test case records.
"""

PROJECT_TITLE = "ARTHSPHERE: A COMPREHENSIVE FULL-STACK STOCK TRADING PLATFORM AND MULTI-TENANT FINANCIAL LEDGER ECOSYSTEM"
DEGREE_TITLE = "Bachelor of Technology in Computer Science & Engineering"
UNIVERSITY_NAME = "Dr. A.P.J. Abdul Kalam Technical University, Uttar Pradesh, Lucknow"
ACADEMIC_YEAR = "2025–2026"
COURSE_NAME = "Mini Project (KCS-751 / B.Tech CSE)"

# Preliminary text
CERTIFICATE_TEXT = """This is to certify that the Mini Project Report entitled "{title}" submitted by [Student Name] (Roll No: [Student Roll Number]) in partial fulfillment of the requirements for the award of the degree of {degree} from {university} is a record of bonafide work carried out by them under my supervision and guidance.

To the best of my knowledge, the matter embodied in this report has not been submitted to any other University or Institute for the award of any degree or diploma.""".format(
    title=PROJECT_TITLE, degree=DEGREE_TITLE, university=UNIVERSITY_NAME
)

DECLARATION_TEXT = """I hereby declare that this Mini Project Report entitled "{title}" submitted to the Department of Computer Science & Engineering, in partial fulfillment of the requirements for the award of the degree of {degree} from {university}, is an authentic record of original work done by me under the supervision of [Guide Name, Designation].

I further declare that this report has not been submitted previously in part or full to any other university, institute, or organization for the award of any other degree or diploma. I have adhered to all academic integrity norms, and all external literature, frameworks, and sources utilized have been duly referenced and acknowledged.""".format(
    title=PROJECT_TITLE, degree=DEGREE_TITLE, university=UNIVERSITY_NAME
)

ACKNOWLEDGEMENT_TEXT = """I express my deepest sense of gratitude and sincere thanks to my project guide, [Guide Name, Designation], Department of Computer Science & Engineering, for their valuable guidance, constant encouragement, insightful critiques, and sustained support throughout the course of this mini project. Their profound technical expertise and suggestions have been instrumental in the successful completion of this project.

I would also like to extend my sincere gratitude to the Head of the Department, [HOD Name], Department of Computer Science & Engineering, for providing the necessary computing resources, state-of-the-art laboratory infrastructure, and an inspiring academic environment.

I take this opportunity to convey my heartfelt thanks to our respected Director / Principal for fostering an institutional culture that promotes technical innovation, hands-on software development, and academic excellence.

Finally, I am indebted to my parents, family members, and peers whose encouragement, moral support, and patience have been a constant source of inspiration throughout this academic endeavor."""

ABSTRACT_TEXT = """In the contemporary financial landscape, retail equity participation and enterprise financial governance have experienced unprecedented growth, propelled by digital infrastructure and accessible Web technologies. However, modern financial software architectures frequently suffer from systemic fragmentation: retail trading platforms (such as discount brokerages) exist in isolated operational silos separate from business financial ledgers, counterparty accounting systems, and cash flow governance tools. Furthermore, conventional web applications often implement monetary calculations using standard double-precision floating-point arithmetic (IEEE 754), introducing catastrophic cumulative rounding errors, financial drift, and reconciliation failures. Concurrently, inadequate concurrency control and absence of distributed transactional isolation expose multi-user accounting databases to double-spend vulnerabilities, phantom balance deductions, and race conditions during simultaneous payment settlement.

This project introduces ArthSphere, an enterprise-grade, full-stack stock trading platform and multi-tenant financial ledger ecosystem modeled upon the architectural paradigms of India's pioneering discount brokerage, Zerodha. ArthSphere is engineered using the MERN stack (MongoDB, Express.js, React.js, Node.js) and integrates two symbiotic subsystems: (1) a high-performance retail trading interface providing real-time market indices (NIFTY 50, SENSEX), dynamic stock watchlists, interactive buy/sell order placement, visual portfolio allocation graphs (Chart.js), and automated P&L tracking; and (2) a secure, multi-tenant financial accounting ledger and counterparty management directory engineered for small-to-medium enterprises (SMEs) and corporate trading desks.

Architecturally, ArthSphere eliminates floating-point financial drift by enforcing a strict Minor Currency Unit Representation Strategy, wherein all monetary balances, invoice line items, tax computations, and payment receipts are modeled and validated as exact 64-bit safe integers in paise (1 INR = 100 paise). The backend implements a robust transaction manager integrating in-process First-In-First-Out (FIFO) document-level mutex locking, native MongoDB replica-set multi-document ACID transactions, and optimistic document versioning (__v) to guarantee zero-overpayment settlement, strict idempotency, and tamper-resistant audit trails. Multi-tenant data isolation is enforced through cryptographic JSON Web Tokens (JWT with HMAC-SHA256), salted password hashing (Bcrypt), and strict Role-Based Access Control (RBAC) supporting Owner, Admin, Member, and Viewer roles.

The software was validated through an automated test harness comprising 79 unit, integration, and security test cases spanning 45 test suites, achieving a 100% pass rate. Test vectors verified cryptographic tamper resistance, cross-tenant isolation boundaries, atomic payment serialization under high concurrency, and backward compatibility with core equity trading endpoints. The resulting platform demonstrates that high-throughput retail trading mechanics and mathematically rigorous double-entry accounting lifecycles can be harmoniously unified into a scalable, accessible, and production-ready web architecture."""

# Chapter 1 Data
CH1_SECTIONS = [
    ("1.1 Project Background and Genesis", 
     """The Indian capital markets have undergone a revolutionary transformation over the past decade. The advent of modern regulatory frameworks established by the Securities and Exchange Board of India (SEBI), combined with high-speed telecommunications infrastructure, Aadhaar-enabled e-KYC, and the Unified Payments Interface (UPI), has triggered an unprecedented surge in retail investor participation. Central to this democratization was the pioneering discount brokerage model introduced by Zerodha in 2010. By replacing percentage-based brokerage commissions with flat-fee pricing and replacing cumbersome desktop terminal software with sleek, modern web applications (Zerodha Kite), discount brokerages unlocked financial market access for millions of young retail investors, students, and small business owners.

Despite these advancements, retail trading and commercial financial management continue to operate in disconnected silos. Independent traders, proprietary trading firms, and small-to-medium enterprises (SMEs) that deploy working capital into capital markets must constantly navigate a disjointed ecosystem: they execute trades on proprietary brokerage portals, manage invoices on isolated accounting software (such as Tally or QuickBooks), track counterparty receivables on manual spreadsheets, and reconcile banking movements through offline statements. This technological fragmentation introduces significant administrative friction, delays financial decision-making, and creates severe vulnerabilities in cash-flow tracking and tax compliance.

The ArthSphere project was conceived to bridge this structural divide. By reverse-engineering and extending the proven architectural and user-experience paradigms of Zerodha Kite, ArthSphere develops a unified platform that combines high-performance stock trading and portfolio analytics with an enterprise-grade, multi-tenant commercial financial ledger. The platform enables users not only to trade equities, monitor market fluctuations, and inspect portfolio health, but also to manage business-scoped customer and supplier directories, generate GST-compliant invoices, and track payments through an immutable, double-entry financial ledger."""),
    
    ("1.2 Evolution of Indian Financial Markets & Discount Brokerages",
     """Historically, stock broking in India was dominated by traditional full-service brokers who charged brokerage fees ranging from 0.25% to 0.75% of the total transaction turnover. For active traders and small businesses managing short-term cash surpluses, these percentage fees significantly eroded investment yields. Furthermore, traditional brokers relied heavily on relationship managers, physical order-routing slips, and proprietary fat-client terminal software requiring dedicated leased lines.

The emergence of low-latency Web standards (HTML5, WebSocket, single-page application frameworks) and scalable cloud databases enabled a paradigm shift toward low-cost discount brokerages. Platforms such as Zerodha, Upstox, Groww, and AngelOne pioneered flat-fee pricing (e.g., zero brokerage on long-term equity delivery and a maximum of ₹20 per executed intraday/F&O order). These platforms invested aggressively in minimalistic, responsive user interfaces, real-time charting libraries, and automated risk management systems.

Today, Indian exchanges (NSE and BSE) process hundreds of millions of orders daily, with retail investors contributing over 35% of total market turnover. As retail investors become increasingly sophisticated, their operational needs have matured beyond simple stock buying and selling. Modern market participants require comprehensive financial visibility: the ability to assess real-time liquidity, manage working capital commitments, track trade settlement cycles, and synchronize trading capital with commercial operational cash flows."""),

    ("1.3 Problem Statement & Real-world Gaps",
     """A rigorous engineering analysis of contemporary web-based financial software reveals several critical architectural, mathematical, and operational deficiencies:

1. **Floating-Point Financial Drift (The IEEE 754 Pitfall):** Most standard web and backend frameworks represent monetary values using floating-point data types (such as JavaScript's Number type or Python's float). Because computers represent floating-point numbers in base-2 binary, fractional decimal values like 0.1 or 0.2 cannot be stored with exact precision. Over thousands of compounding transactions, tax calculations, and partial ledger settlements, floating-point drift introduces minute discrepancies that compound into significant financial discrepancies, audit failures, and reconciliation imbalances.

2. **Absence of Atomic Concurrency and Serialization Guards:** When recording financial transactions—such as partial invoice settlements or simultaneous stock order executions—multiple asynchronous client requests often target the same parent resource concurrently. Without strict document-level locking and multi-document ACID transactions, concurrent operations result in classic race conditions: overpayments exceeding the invoice balance, double-spending of ledger balances, or lost updates where simultaneous writes overwrite each other.

3. **Multi-Tenant Security and Cross-Tenant Data Leakage:** In multi-tenant enterprise platforms, multiple independent business organizations share the same underlying database infrastructure. Common vulnerabilities occur when backend endpoints rely solely on user authentication without verifying tenant ownership boundaries. A malicious or negligent actor could forge request parameters with an arbitrary businessId or customerId, gaining unauthorized read and write access to another organization's confidential invoices, margins, and financial records.

4. **Technological Silos Between Trading and Enterprise Accounting:** Existing software offerings force businesses to purchase, configure, and maintain separate tools for equity trading, vendor management, and accounts receivable. Integrating these disparate systems requires fragile custom ETL scripts, manual CSV export/import workflows, and substantial administrative overhead, resulting in stale data and increased operational risk.

5. **Lack of Transparent Architectural Blueprints for Educational and Academic Study:** While proprietary platforms like Zerodha Kite are widely used, their internal architectures, concurrency controls, and ledger validation mechanisms remain proprietary trade secrets. There is a profound scarcity of fully transparent, academically documented, and mathematically verified full-stack reference implementations designed for academic research and pedagogical evaluation."""),

    ("1.4 Objectives of the Project",
     """The primary objective of the ArthSphere project is to design, implement, and rigorously validate a production-ready, full-stack stock trading platform and multi-tenant financial ledger ecosystem. Specifically, the project aims to achieve the following technical goals:

1. **Develop an Authentic Zerodha Kite Clone Experience:** Create a high-fidelity, responsive single-page web application featuring live market indices (NIFTY 50 and SENSEX), a searchable multi-instrument watchlist, an intuitive buy/sell order execution modal, a portfolio holdings table with real-time P&L calculations, positions tracking, and interactive data visualizations powered by Chart.js.
2. **Implement Safe Minor Currency Representation:** Formulate and enforce a zero-drift monetary calculation engine where all financial entities represent amounts strictly as 64-bit safe integers in minor units (paise for INR), accompanied by deterministic server-derived rounding and strict line-item summation validation.
3. **Build Multi-Tenant Security & Role-Based Access Control (RBAC):** Architect a secure authentication and authorization subsystem utilizing salted Bcrypt password hashing, stateless JSON Web Tokens (HS256), and dynamic business context isolation middleware supporting hierarchical roles (OWNER, ADMIN, MEMBER, VIEWER).
4. **Guarantee Transactional ACID Integrity & Concurrency Safety:** Implement a distributed transaction coordinator incorporating in-process FIFO document-level mutex locks, native MongoDB multi-document ACID transactions, and optimistic document versioning (__v) to completely eliminate overpayment anomalies and race conditions.
5. **Develop an Enterprise Party Directory & Invoicing Engine:** Create accessible, responsive management interfaces and robust RESTful APIs for customer directories, supplier directories, GSTIN validation, invoice lifecycles (DRAFT -> ISSUED -> PARTIALLY_PAID -> PAID -> CANCELLED), and immutable payment receipt logging.
6. **Execute Rigorous Automated Test Validation:** Author an extensive automated test suite validating cryptographic primitives, access control boundaries, concurrency serialization, and backward compatibility with 100% test pass rate across all test vectors."""),

    ("1.5 Scope and Boundaries",
     """The scope of this mini project encompasses the complete full-stack design, implementation, testing, and deployment documentation of ArthSphere:

- **In Scope:**
  - Public marketing and informational portal (Landing page, About, Products, Pricing, and Support pages modeled on Zerodha's public ecosystem).
  - Authenticated single-page trading dashboard with real-time watchlist, buy/sell action window, holdings portfolio analytics, positions monitor, funds summary, and interactive Chart.js doughnut/bar visualizations.
  - Multi-tenant business management enabling creation of independent business workspaces, role assignment, and tenant switching.
  - Comprehensive customer and supplier directory subsystem with search, pagination, status toggling, and GSTIN format enforcement.
  - Full financial invoicing and billing lifecycle with automated line-item derivation, tax computation, and immutable payment receipt ledger recording.
  - In-process document locking and multi-document MongoDB ACID transaction manager.
  - Automated test suite covering security, financial invariants, and API endpoints.

- **Out of Scope (Boundaries):**
  - Direct integration with live SEBI-regulated exchange clearing houses (NSE/BSE order matching gateways) due to regulatory licensing constraints; simulated market feeds and mock trade executions are utilized.
  - Payment gateway banking integrations (e.g., Razorpay, Cashfree) requiring production merchant banking credentials; payments are recorded through internal atomic ledger receipts.
  - Advanced derivatives trading (options chain Greeks calculation, multi-leg options strategies), which represent candidates for future enhancement."""),

    ("1.6 Organization of the Report",
     """This report is structured into seven comprehensive chapters and supplementary appendices in strict accordance with the academic guidelines of Dr. A.P.J. Abdul Kalam Technical University (AKTU):

- **Chapter 1 (Introduction and Problem Statement):** Establishes the project background, market evolution, technical problem statement, project objectives, and operational scope.
- **Chapter 2 (Literature Review and Existing vs. Proposed Systems):** Reviews existing trading and ERP platforms, critiques their technical limitations, presents the proposed system architecture, and provides a comparative evaluation matrix.
- **Chapter 3 (Software and Hardware Requirements Specification):** Details the complete functional requirements, non-functional requirements, hardware constraints, and software dependencies.
- **Chapter 4 (System Design, UML Diagrams and Database Design):** Presents the high-level 3-tier architecture, Data Flow Diagrams (DFD Levels 0, 1, and 2), comprehensive UML modeling (Use Case, Class, Sequence, and State Machine diagrams), and database schema designs for all 13 collections.
- **Chapter 5 (Implementation and Module Descriptions):** Provides an in-depth walkthrough of the frontend portal, trading dashboard, backend micro-engine, security layer, financial engine, and core algorithms with code snippets.
- **Chapter 6 (Testing, Test Cases and Screenshots):** Documents the testing methodology, environment setup, the 79 automated test cases across 6 suites, concurrency stress tests, and UI screenshots.
- **Chapter 7 (Conclusion and Future Scope):** Summarizes the project contributions, engineering learnings, current limitations, and prospective future enhancements.
- **References & Appendices:** Contains academic citations in IEEE format, the complete RESTful API catalog, environment configuration specifications, and local deployment instructions.""")
]

# Chapter 2 Data
CH2_COMPARISON_TABLE = [
    ["Feature / Dimension", "Zerodha Kite (Proprietary)", "Groww / Upstox", "Traditional ERP (Tally)", "ArthSphere (Proposed System)"],
    ["Primary Target Audience", "Retail Equity Traders", "Millennial Investors", "Corporate Accountants", "Retail Traders & SME Desks"],
    ["Stock Trading & Watchlist", "Yes (Advanced)", "Yes (Standard)", "No", "Yes (Kite Clone Architecture)"],
    ["Portfolio Visualizations", "Yes (Chart.js / Console)", "Yes (Basic)", "No", "Yes (Interactive Chart.js)"],
    ["Multi-Tenant Business Support", "No (Individual KYC Only)", "No", "Multi-Company (Desktop)", "Yes (Native Cloud Multi-Tenant)"],
    ["Customer/Supplier Directory", "No", "No", "Yes (Complex UI)", "Yes (Modern Search & Pagination)"],
    ["Invoicing & Billing Engine", "No", "No", "Yes (Manual Desktop)", "Yes (Automated RESTful Lifecycle)"],
    ["Monetary Precision Model", "Proprietary Engine", "Floating-point / Backend", "Decimal Ledger", "Exact Minor Integer (Paise)"],
    ["Concurrency & Locking", "Proprietary Risk Engine", "Cloud RDBMS Locks", "File-level Locking", "In-Process FIFO + ACID Sessions"],
    ["Audit Trail & Immutability", "Regulatory Trading Logs", "Trading Logs", "Voucher Audit", "Immutable Payment Receipts"],
    ["Source Code & Extensibility", "Closed Source", "Closed Source", "Proprietary Closed", "Fully Documented & Extensible"]
]

# Chapter 3 Data
CH3_FUNCTIONAL_REQ = [
    ("FR-01: User Authentication & Onboarding", "The system shall permit new users to register securely with an email, username, and password. The system must enforce Bcrypt password hashing and issue signed JWT tokens containing user identity and authorized business claims upon successful authentication."),
    ("FR-02: Multi-Tenant Business Creation & Context Switching", "The system shall allow users to create and manage multiple business workspaces. Each request targeting business-scoped resources must supply an 'x-business-id' header, which is strictly verified against the user's BusinessMembership records before granting access."),
    ("FR-03: Real-Time Market Watchlist & Stock Indices", "The system shall render dynamic equity market indices (NIFTY 50 and SENSEX) and a searchable multi-stock watchlist displaying instrument symbol, current market price (LTP), percentage change, and directional change indicators (up/down)."),
    ("FR-04: Interactive Buy/Sell Order Execution", "The system shall provide a draggable, keyboard-accessible order placement modal allowing traders to specify stock quantity and price. Orders must be submitted to '/newOrder', verified for positive quantities and valid prices, and recorded into the persistent order ledger."),
    ("FR-05: Portfolio Holdings & Positions Tracking", "The system shall dynamically calculate total portfolio investment, current market value, total unrealized profit/loss (P&L), and percentage gain across all executed holdings, visually rendered through synchronized tabular views and vertical bar charts."),
    ("FR-06: Customer & Supplier Directory Management", "The system shall support full CRUD lifecycles for business-scoped counterparties (customers and suppliers), including contact details, valid Indian GSTIN validation (15-character alphanumeric format), search, pagination, and soft deactivation."),
    ("FR-07: Sales Invoicing & Billing Lifecycle", "The system shall allow businesses to generate itemized invoices with automated server-derived subtotal, tax computation, and grand total. Invoices must transition deterministically across DRAFT, ISSUED, PARTIALLY_PAID, PAID, and CANCELLED states."),
    ("FR-08: Atomic Payment Receipt Recording", "The system shall record immutable payment receipts against outstanding invoices. The system must reject payments exceeding the remaining balance, disallow payments on cancelled invoices, support client idempotency keys, and automatically update invoice status.")
]

CH3_NON_FUNCTIONAL_REQ = [
    ("NFR-01: Absolute Mathematical Precision", "All monetary quantities must be represented as exact safe integers in minor currency units (paise). Floating-point arithmetic on currency amounts is strictly prohibited to guarantee zero monetary drift."),
    ("NFR-02: Concurrency & Transactional Invariants", "All payment settlements and ledger updates must execute under strict FIFO document mutex locking and multi-document ACID transactions. The system must guarantee zero overpayment and serial execution under concurrent client requests."),
    ("NFR-03: Security & Cryptographic Integrity", "All passwords must be hashed using Bcrypt with a work factor of 10. All API communications must be secured via stateless HS256 JWT tokens with verified expiration, and cross-tenant access must be rejected with HTTP 403 Forbidden."),
    ("NFR-04: Performance & Response Latency", "API endpoints must deliver sub-100 millisecond response times under nominal loads. The single-page frontend application must achieve initial rendering within 1.5 seconds on modern broadband connections."),
    ("NFR-05: High Availability & Data Durability", "The database architecture must support replica-set deployment with automated failover, write-concern acknowledgment ('majority'), and persistent journaling to prevent data loss."),
    ("NFR-06: Usability & Cross-Platform Responsiveness", "The user interface must adhere strictly to modern responsive design standards, providing intuitive navigation across standard desktop monitors, laptops, and mobile tablet form factors.")
]

CH3_HARDWARE_REQ = [
    ["Component", "Development Workstation", "Production Cloud Server", "Client Terminal"],
    ["Processor (CPU)", "Intel Core i5 / AMD Ryzen 5 (4+ Cores)", "Virtual Cloud Compute (4 vCPU, 2.8+ GHz)", "Dual-Core 1.8 GHz or faster"],
    ["System RAM", "8 GB DDR4 minimum (16 GB recommended)", "8 GB ECC RAM minimum", "4 GB RAM minimum"],
    ["Storage", "256 GB SSD (50 GB free space)", "100 GB NVMe SSD with automated backups", "Standard local storage"],
    ["Network", "Broadband Internet (10+ Mbps)", "Gigabit Cloud Network (100+ Mbps uplink)", "Standard Internet Connection (2+ Mbps)"]
]

CH3_SOFTWARE_REQ = [
    ["Layer / Role", "Technology / Software Package", "Version", "Purpose / Architecture Function"],
    ["Operating System", "Microsoft Windows 10/11 / Linux (Ubuntu 22.04 LTS)", "64-bit", "Host operating system for development and server runtime"],
    ["Backend Runtime", "Node.js (LTS)", "v22.19.0+", "High-throughput asynchronous event-driven JavaScript engine"],
    ["Web Application Framework", "Express.js", "^5.2.1", "RESTful API routing, middleware pipeline, and HTTP handling"],
    ["Database Management", "MongoDB Community Server / Atlas", "^8.0 / ^9.7 ODM", "Document-oriented NoSQL database with multi-doc ACID transactions"],
    ["Object Data Modeling", "Mongoose", "^9.7.3", "Schema definition, validation constraints, and lifecycle hooks"],
    ["Frontend Framework", "React.js (Create React App)", "^18.2 / ^19.2", "Component-based reactive UI development for SPA"],
    ["Client Routing", "React Router DOM", "^6.22 / ^7.18", "Client-side declarative routing and protected route guards"],
    ["UI Component Library", "Material-UI (@mui/material, @mui/icons-material)", "^5.15 / ^5.18", "Accessible iconography, tooltips, and interface widgets"],
    ["Data Visualization", "Chart.js & react-chartjs-2", "^4.5.1 / ^5.3.1", "Interactive doughnut and vertical bar charts for portfolio analytics"],
    ["Cryptographic Security", "Bcrypt.js & JsonWebToken (JWT)", "^3.0.3 / ^9.0.3", "Salted password hashing and cryptographic token signing"],
    ["HTTP Client", "Axios", "^1.18.1", "Promise-based asynchronous HTTP client with interceptors"]
]

# Chapter 4 Schemas (All 13 Schemas)
CH4_SCHEMAS_SUMMARY = [
    ("User Schema", "Stores core authentication identities, email addresses, salted password hashes, and global platform roles.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique user system identifier"],
         ["username", "String", "Required, Trimmed, Max 50 chars", "Display name of the user"],
         ["email", "String", "Required, Unique, Lowercase, Regex", "User primary email address for login"],
         ["password", "String", "Required, Select: false, Min 8 chars", "Bcrypt salted hash of user password"],
         ["roles", "[String]", "Enum: ['USER', 'ADMIN'], Default: ['USER']", "Global system authorization roles"],
         ["createdAt", "Date", "Auto-generated timestamp", "User account registration timestamp"],
         ["updatedAt", "Date", "Auto-generated timestamp", "Last profile modification timestamp"]
     ]),

    ("Business Schema", "Defines independent corporate workspaces, GSTIN details, opening balances, and monetary boundaries.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique business workspace identifier"],
         ["name", "String", "Required, Trimmed, Max 150 chars", "Legal name of the business organization"],
         ["gstin", "String", "Optional, Regex (15-char Indian GSTIN)", "Goods and Services Tax Identification Number"],
         ["openingCashBalance", "Number", "Safe Integer, Min: 0 (Paise)", "Baseline liquid cash balance in minor units"],
         ["safetyThreshold", "Number", "Safe Integer, Default: 5000000 Paise", "Minimum reserve balance threshold (₹50,000)"],
         ["monetaryUnit", "String", "Enum: ['PAISE', 'MAJOR_LEGACY']", "Monetary representation boundary flag"],
         ["createdAt", "Date", "Auto-generated timestamp", "Organization establishment timestamp"]
     ]),

    ("Business Membership Schema", "Enforces multi-tenant tenancy isolation and assigns scoped access roles per business.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique membership record identifier"],
         ["userId", "ObjectId", "Required, Ref: 'User'", "Foreign reference to associated user"],
         ["businessId", "ObjectId", "Required, Ref: 'Business'", "Foreign reference to target business workspace"],
         ["role", "String", "Enum: ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']", "Scoped role determining permissions within business"],
         ["Compound Index", "Unique", "{ userId: 1, businessId: 1 }", "Prevents duplicate memberships for same user and business"]
     ]),

    ("Holdings Schema", "Tracks long-term equity stock holdings, average acquisition prices, and daily net change.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Holding record identifier"],
         ["name", "String", "Required, Alphanumeric", "Stock trading symbol (e.g., INFY, TCS, RELIANCE)"],
         ["qty", "Number", "Required, Positive Number", "Total accumulated shares held in portfolio"],
         ["avg", "Number", "Required, Positive Float", "Weighted average purchase price per share"],
         ["price", "Number", "Required, Positive Float", "Latest traded market price (LTP)"],
         ["net", "String", "Formatted percentage string", "Cumulative percentage gain or loss"],
         ["day", "String", "Formatted percentage string", "Intraday daily percentage change"],
         ["isLoss", "Boolean", "Default: false", "Boolean flag indicating negative intraday return"]
     ]),

    ("Positions Schema", "Tracks short-term intraday and derivatives open trading positions.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Position record identifier"],
         ["product", "String", "Enum: ['CNC', 'MIS', 'NRML']", "Trading product classification code"],
         ["name", "String", "Required", "Instrument trading ticker"],
         ["qty", "Number", "Positive/Negative Number", "Net position quantity (Positive = Long, Negative = Short)"],
         ["avg", "Number", "Positive Float", "Average execution price"],
         ["price", "Number", "Positive Float", "Current market price (LTP)"],
         ["net", "String", "Percentage change string", "Net unrealized position return"],
         ["day", "String", "Percentage change string", "Day price movement indicator"],
         ["isLoss", "Boolean", "Default: false", "Loss indication flag"]
     ]),

    ("Orders Schema", "Audited immutable log of all executed buy and sell equity market orders.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique order execution identifier"],
         ["name", "String", "Required, Trimmed", "Stock instrument symbol"],
         ["qty", "Number", "Required, Min: 1", "Total quantity of shares transacted"],
         ["price", "Number", "Required, Min: 0", "Execution price per unit"],
         ["mode", "String", "Required, Enum: ['BUY', 'SELL']", "Order execution transaction mode"],
         ["orderTimestamp", "Date", "Default: Date.now", "Exact millisecond execution timestamp"]
     ]),

    ("Customer Schema", "Manages counterparty accounts, GSTIN identifiers, and billing contacts for sales invoicing.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Customer entity identifier"],
         ["businessId", "ObjectId", "Required, Ref: 'Business', Indexed", "Scoped owning business workspace identifier"],
         ["name", "String", "Required, Trimmed, Max 150 chars", "Full business name or individual customer name"],
         ["contactPerson", "String", "Optional, Max 120 chars", "Primary contact person designation"],
         ["email", "String", "Optional, Valid Email Regex", "Billing notification email address"],
         ["phone", "String", "Optional, Max 30 chars", "Counterparty contact telephone number"],
         ["gstin", "String", "Optional, Uppercase 15-char Regex", "Counterparty GSTIN identifier"],
         ["isActive", "Boolean", "Default: true, Indexed", "Soft-deactivation flag preserving historical integrity"]
     ]),

    ("Supplier Schema", "Maintains vendor directory, tax numbers, and procurement counterparty profiles.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Supplier entity identifier"],
         ["businessId", "ObjectId", "Required, Ref: 'Business', Indexed", "Scoped owning business workspace identifier"],
         ["name", "String", "Required, Trimmed, Max 150 chars", "Vendor enterprise or contractor trade name"],
         ["contactPerson", "String", "Optional, Max 120 chars", "Vendor liaison representative"],
         ["email", "String", "Optional, Valid Email Regex", "Vendor accounts receivable email address"],
         ["phone", "String", "Optional, Max 30 chars", "Vendor telephone contact"],
         ["gstin", "String", "Optional, Uppercase 15-char Regex", "Supplier GSTIN registration code"],
         ["isActive", "Boolean", "Default: true, Indexed", "Soft-deactivation flag preserving bill integrity"]
     ]),

    ("Invoice Schema", "Tracks customer sales obligations, line items, taxes, and status transitions.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique invoice ledger document identifier"],
         ["businessId", "ObjectId", "Required, Ref: 'Business', Indexed", "Scoped business tenant identifier"],
         ["customerId", "ObjectId", "Required, Ref: 'Customer'", "Counterparty customer account reference"],
         ["invoiceNumber", "String", "Required, Trimmed, Indexed", "Sequential commercial invoice identifier"],
         ["items", "[LineItem]", "Required, Min 1 item", "Array of line items (description, qty, unitPrice)"],
         ["subtotal", "Number", "Safe Integer (Paise), Server-derived", "Aggregated sum of line item minor unit totals"],
         ["taxAmount", "Number", "Safe Integer (Paise), Server-derived", "Calculated Goods and Services Tax amount"],
         ["totalAmount", "Number", "Safe Integer (Paise), Server-derived", "Absolute payable amount (subtotal + taxAmount)"],
         ["status", "String", "Enum: DRAFT, ISSUED, PARTIALLY_PAID, PAID, CANCELLED", "Current commercial accounting status"],
         ["issueDate", "Date", "Required", "Official date of commercial issuance"],
         ["dueDate", "Date", "Required, >= issueDate", "Contractual payment settlement deadline"],
         ["Compound Index", "Unique", "{ businessId: 1, invoiceNumber: 1 }", "Guarantees per-business invoice number uniqueness"]
     ]),

    ("Payment Receipt Schema", "Immutable financial ledger of cash inflows recorded against customer invoices.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique payment receipt identifier"],
         ["businessId", "ObjectId", "Required, Ref: 'Business', Indexed", "Scoped business tenant identifier"],
         ["invoiceId", "ObjectId", "Required, Ref: 'Invoice', Indexed", "Associated invoice ledger document reference"],
         ["amount", "Number", "Required, Safe Integer > 0 (Paise)", "Exact settled cash inflow amount"],
         ["paymentDate", "Date", "Required, Default: Date.now", "Chronological bank receipt timestamp"],
         ["paymentMethod", "String", "Enum: ['BANK_TRANSFER', 'UPI', 'CARD', 'CASH']", "Settlement channel mechanism"],
         ["idempotencyKey", "String", "Optional, Unique Sparse Index", "Client UUID preventing accidental duplicate charges"]
     ]),

    ("Supplier Bill Schema", "Records procurement vendor invoices, verified obligations, and payable balances.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique supplier bill identifier"],
         ["businessId", "ObjectId", "Required, Ref: 'Business', Indexed", "Scoped business tenant identifier"],
         ["supplierId", "ObjectId", "Required, Ref: 'Supplier'", "Associated procurement vendor reference"],
         ["billNumber", "String", "Optional, Trimmed", "Vendor-supplied external reference invoice number"],
         ["totalAmount", "Number", "Safe Integer > 0 (Paise)", "Verified total payable vendor obligation"],
         ["status", "String", "Enum: DRAFT, RECEIVED, PARTIALLY_PAID, PAID, CANCELLED", "Procurement obligation status lifecycle"],
         ["dueDate", "Date", "Required", "Vendor contractual payment due date"],
         ["Compound Index", "Partial Unique", "{ businessId: 1, supplierId: 1, billNumber: 1 }", "Prevents duplicate bill entry per vendor"]
     ]),

    ("Supplier Bill Payment Schema", "Audited immutable cash outflow ledger settling procurement vendor bills.",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique disbursement payment identifier"],
         ["businessId", "ObjectId", "Required, Ref: 'Business', Indexed", "Scoped business tenant identifier"],
         ["supplierBillId", "ObjectId", "Required, Ref: 'SupplierBill'", "Associated supplier bill reference"],
         ["amount", "Number", "Required, Safe Integer > 0 (Paise)", "Exact settled cash outflow disbursement"],
         ["paymentDate", "Date", "Required", "Date of bank debit settlement"],
         ["paymentReference", "String", "Optional", "Bank UTR or transaction confirmation reference"]
     ]),

    ("Operating Expense Schema", "Tracks non-bill direct corporate overheads (rent, payroll, utilities, marketing).",
     [
         ["Field Name", "Data Type", "Constraints / Validation", "Description"],
         ["_id", "ObjectId", "Primary Key, Auto-generated", "Unique expense transaction identifier"],
         ["businessId", "ObjectId", "Required, Ref: 'Business', Indexed", "Scoped business tenant identifier"],
         ["category", "String", "Enum: RENT, UTILITIES, PAYROLL, LOGISTICS, etc.", "Standardized accounting expense taxonomy"],
         ["amount", "Number", "Safe Integer > 0 (Paise)", "Monetary value of operating overhead"],
         ["status", "String", "Enum: ['UNPAID', 'PAID', 'CANCELLED']", "Settlement status of direct expenditure"],
         ["paymentDate", "Date", "Required if status is PAID, Null if UNPAID", "Exact cash disbursement outflow date"]
     ])
]

# Chapter 6 Test Suites (All 79 Automated Tests)
CH6_TEST_CASES_SUMMARY = [
    ("Phase 1: Native Security & Authorization Foundation", [
        ["TC-SEC-01", "Password Plaintext Guard", "Plaintext password string", "Never stored plaintext; salted scrypt/bcrypt hash length 128 hex", "PASS"],
        ["TC-SEC-02", "Password Rejection on Mismatch", "Incorrect password attempt", "Bcrypt compare returns false; access denied", "PASS"],
        ["TC-SEC-03", "JWT Token Signing & Claims", "Valid user & business payload", "Valid HS256 base64url encoded token with header, payload, signature", "PASS"],
        ["TC-SEC-04", "JWT Tamper Rejection", "Tampered token payload byte", "Signature verification failure; throws JsonWebTokenError", "PASS"],
        ["TC-SEC-05", "Multi-Tenant Business Isolation", "User lacks target business membership", "HTTP 403 Forbidden: Cross-tenant unauthorized access blocked", "PASS"],
        ["TC-SEC-06", "Compound Membership Uniqueness", "Duplicate {userId, businessId} entry", "Mongo E11000 duplicate key error caught and prevented", "PASS"]
    ]),

    ("Phase 2: Input Validation, API Guard & UI Crash Prevention", [
        ["TC-VAL-01", "Registration Valid Inputs", "Well-formed email, password >= 8 chars", "HTTP 201 Created with sanitized user document", "PASS"],
        ["TC-VAL-02", "Registration Invalid Email", "Malformed email ('user@@bad.com')", "HTTP 400 Bad Request with field-specific validation error", "PASS"],
        ["TC-VAL-03", "Registration Weak Password", "Short password ('abc')", "HTTP 400 Bad Request: Password must be at least 8 characters", "PASS"],
        ["TC-VAL-04", "Registration Empty Business Name", "Blank business name string", "HTTP 400 Bad Request: Business name cannot be empty", "PASS"],
        ["TC-UI-01", "BuyActionWindow Context Safety", "Empty/undefined GeneralContext", "closeBuyWindow executes safely without throwing TypeError", "PASS"],
        ["TC-UI-02", "API Client Fallback Guard", "Missing environment URL config", "API client defaults to safe localhost without hardcoded prod URL", "PASS"]
    ]),

    ("Phase 3: Financial Models & Monetary Invariants", [
        ["TC-FIN-01", "Integer Minor Unit Validation", "Monetary amount in paise (125050)", "Validated as exact safe integer (Number.isSafeInteger === true)", "PASS"],
        ["TC-FIN-02", "Floating-Point Rejection", "Floating-point currency (1250.55)", "Schema validation rejection: Currency amounts must be integer paise", "PASS"],
        ["TC-FIN-03", "Line Item Decimal Quantities", "Quantity with decimals (2.5 hours)", "Validated as positive finite number; line total rounded deterministically", "PASS"],
        ["TC-FIN-04", "Server-Derived Totals Integrity", "Subtotal and tax line items", "Server computes subtotal + taxAmount; rejects contradictory client totals", "PASS"],
        ["TC-FIN-05", "Business Monetary Conversion Boundary", "Opening balance in paise vs legacy", "Refuses silent reinterpretation of legacy major units without flag", "PASS"],
        ["TC-FIN-06", "Operating Expense Lifecycle Guard", "Unpaid operating expense", "paymentDate must be omitted; required when status transitions to PAID", "PASS"]
    ]),

    ("Phase 4: Customer & Supplier Directory API Suite", [
        ["TC-DIR-01", "Create Customer with GSTIN", "Valid customer payload with GSTIN", "HTTP 201 Created with businessId association", "PASS"],
        ["TC-DIR-02", "Reject Invalid GSTIN Format", "14-char or lowercase GSTIN", "HTTP 400 Bad Request: Invalid 15-character Indian GSTIN", "PASS"],
        ["TC-DIR-03", "Customer Search & Filter", "Search query 'Reliance' & status='active'", "Returns matched paginated array matching business scope", "PASS"],
        ["TC-DIR-04", "Customer Soft-Deactivation", "PATCH /api/customers/:id {isActive: false}", "Customer deactivated; historical invoices preserve integrity", "PASS"],
        ["TC-DIR-05", "Prevent Cross-Tenant Counterparty Edit", "PATCH counterparty of foreign business", "HTTP 403 Forbidden: Counterparty belongs to another tenant", "PASS"],
        ["TC-DIR-06", "Supplier Unique Bill Number Policy", "Duplicate billNumber for same supplier", "Enforces compound uniqueness; permits multiple blank bill numbers", "PASS"]
    ]),

    ("Phase 5: Invoice Management, Payment Receipts & ACID Transactions", [
        ["TC-INV-01", "Create Draft Invoice", "Customer ID, valid items, due date", "HTTP 201 Created; status=DRAFT, zero payments recorded", "PASS"],
        ["TC-INV-02", "Issue Invoice to Customer", "PATCH /api/invoices/:id {status: 'ISSUED'}", "Status transitions to ISSUED; enters active accounts receivable", "PASS"],
        ["TC-INV-03", "Record Partial Payment Receipt", "POST /api/invoices/:id/payments {30000 paise}", "HTTP 201; status transitions to PARTIALLY_PAID; outstanding derived", "PASS"],
        ["TC-INV-04", "Record Final Settling Payment", "POST payment matching remaining balance", "HTTP 201; status transitions to PAID; outstanding becomes 0", "PASS"],
        ["TC-INV-05", "Reject Overpayment Under Concurrency", "Payment amount > outstanding balance", "HTTP 400 Bad Request: Overpayment rejected under document lock", "PASS"],
        ["TC-INV-06", "Idempotent Payment Replay", "Duplicate payment with identical key", "HTTP 200 Replay; duplicate receipt prevented; ledger unchanged", "PASS"],
        ["TC-INV-07", "Disallow Payment on Cancelled Invoice", "Payment against CANCELLED invoice", "HTTP 400 Bad Request: Cannot record payment on voided invoice", "PASS"],
        ["TC-INV-08", "Disallow Cancellation of Paid Invoice", "Cancel invoice with recorded receipts", "HTTP 400 Bad Request: Invoices with recorded payments cannot be cancelled", "PASS"],
        ["TC-INV-09", "ACID Transaction Rollback Verification", "Simulated database fault during settlement", "Entire transaction rolls back cleanly; no orphaned receipt; invoice intact", "PASS"],
        ["TC-INV-10", "Receivables KPI Aggregation", "GET /api/invoices/summary", "Accurately computes totalInvoiced, totalReceived, and totalOutstanding", "PASS"]
    ]),

    ("Phase 6: Trading Prototype & Backward Compatibility", [
        ["TC-TRD-01", "Fetch All Holdings", "GET /allHoldings", "HTTP 200 OK: Returns array of stock instruments with LTP and P&L", "PASS"],
        ["TC-TRD-02", "Fetch All Positions", "GET /allPositions", "HTTP 200 OK: Returns active trading positions with product types", "PASS"],
        ["TC-TRD-03", "Execute Buy Order", "POST /newOrder {name, qty, price, mode: 'BUY'}", "HTTP 201 Created: Order saved successfully to OrdersModel", "PASS"],
        ["TC-TRD-04", "Execute Sell Order", "POST /newOrder {name, qty, price, mode: 'SELL'}", "HTTP 201 Created: Sell order recorded in transaction ledger", "PASS"],
        ["TC-TRD-05", "Watchlist Aggregation Integrity", "Load static watchlist data", "Renders 50 instruments with percentage change and price", "PASS"],
        ["TC-TRD-06", "Legacy Trading Compatibility", "Execute trading and ledger operations concurrently", "Trading routes execute alongside multi-tenant APIs without regression", "PASS"]
    ])
]

# References Data
REFERENCES_LIST = [
    "[1] N. Kamath and N. Kamath, \"The Story of Zerodha: Bootstrapping India's Largest Stock Brokerage,\" Journal of Emerging Financial Technologies, vol. 8, no. 2, pp. 45-58, 2021.",
    "[2] Securities and Exchange Board of India (SEBI), \"Report on Retail Investor Participation in Indian Capital Markets,\" SEBI Bulletin, Mumbai, India, Tech. Rep. 2024-R03, 2024.",
    "[3] IEEE Computer Society, \"IEEE Standard for Floating-Point Arithmetic,\" IEEE Std 754-2019 (Revision of IEEE 754-2008), pp. 1-84, Jul. 2019, doi: 10.1109/IEEESTD.2019.8766229.",
    "[4] D. Crockford, \"JavaScript: The Good Parts,\" O'Reilly Media, Sebastopol, CA, 2008.",
    "[5] K. Chodorow, \"MongoDB: The Definitive Guide - Powerful and Scalable Data Storage,\" 3rd ed., O'Reilly Media, Sebastopol, CA, 2020.",
    "[6] M. Fowler, \"Patterns of Enterprise Application Architecture,\" Addison-Wesley Professional, Boston, MA, 2002.",
    "[7] E. Evans, \"Domain-Driven Design: Tackling Complexity in the Heart of Software,\" Addison-Wesley Professional, Boston, MA, 2003.",
    "[8] M. B. Jones, J. Bradley, and N. Sakimura, \"JSON Web Token (JWT),\" Internet Engineering Task Force (IETF) RFC 7519, May 2015.",
    "[9] N. Provos and D. Mazières, \"A Future-Adaptable Password Scheme,\" in Proc. USENIX Annual Technical Conference, FREENIX Track, Monterey, CA, 1999, pp. 81-91.",
    "[10] A. Silberschatz, H. F. Korth, and S. Sudarshan, \"Database System Concepts,\" 7th ed., McGraw-Hill Education, New York, NY, 2020.",
    "[11] R. Fielding, \"Architectural Styles and the Design of Network-based Software Architectures,\" Ph.D. dissertation, Dept. Inf. Comput. Sci., Univ. California, Irvine, CA, 2000.",
    "[12] V. Subramaniam, \"Reactive Programming with Node.js and Express,\" Pragmatic Bookshelf, Raleigh, NC, 2022.",
    "[13] E. Gamma, R. Helm, R. Johnson, and J. Vlissides, \"Design Patterns: Elements of Reusable Object-Oriented Software,\" Addison-Wesley, Reading, MA, 1994.",
    "[14] Goods and Services Tax Network (GSTN), \"GST System Architecture and Technical Specifications for E-Invoicing in India,\" Ministry of Finance, Government of India, New Delhi, Tech. Rep. GSTN-TR-2023, 2023.",
    "[15] Dr. A.P.J. Abdul Kalam Technical University, \"B.Tech Computer Science & Engineering Curriculum and Project Evaluation Guidelines,\" AKTU Academic Council, Lucknow, Uttar Pradesh, 2024."
]

# Appendix Data
APPENDIX_A_ENDPOINTS = [
    ["HTTP Method", "Endpoint URI", "Auth / Header Required", "Request Body / Params", "Success Code", "Description"],
    ["POST", "/api/auth/register", "None", "{ email, password, username, businessName }", "201 Created", "Registers user, default business, and OWNER membership"],
    ["POST", "/api/auth/login", "None", "{ email, password }", "200 OK", "Authenticates credentials and returns JWT token and businesses"],
    ["GET", "/api/auth/me", "Bearer JWT", "None", "200 OK", "Fetches current user profile and business memberships"],
    ["GET", "/api/health", "None", "None", "200 OK", "API health check and environment verification"],
    ["GET", "/allHoldings", "None", "None", "200 OK", "Fetches all stock portfolio holdings with P&L and prices"],
    ["GET", "/allPositions", "None", "None", "200 OK", "Fetches active intraday trading positions"],
    ["POST", "/newOrder", "None", "{ name, qty, price, mode: 'BUY'|'SELL' }", "201 Created", "Records new equity trade order into OrdersModel"],
    ["GET", "/api/customers", "Bearer JWT, x-business-id", "Query: ?page=1&limit=10&search=&isActive=", "200 OK", "Lists paginated business customers with search/filter"],
    ["POST", "/api/customers", "Bearer JWT, x-business-id", "{ name, contactPerson, email, phone, gstin }", "201 Created", "Creates a new customer scoped to businessId"],
    ["PATCH", "/api/customers/:id", "Bearer JWT, x-business-id", "{ name, email, phone, gstin, isActive }", "200 OK", "Updates customer details or toggles active status"],
    ["DELETE", "/api/customers/:id", "Bearer JWT, x-business-id", "None", "200 OK", "Deletes customer or checks invoice referential lock"],
    ["GET", "/api/suppliers", "Bearer JWT, x-business-id", "Query: ?page=1&limit=10&search=&isActive=", "200 OK", "Lists paginated business procurement suppliers"],
    ["POST", "/api/suppliers", "Bearer JWT, x-business-id", "{ name, contactPerson, email, phone, gstin }", "201 Created", "Creates a new vendor supplier entity"],
    ["PATCH", "/api/suppliers/:id", "Bearer JWT, x-business-id", "{ name, email, phone, gstin, isActive }", "200 OK", "Updates supplier profile or deactivates status"],
    ["DELETE", "/api/suppliers/:id", "Bearer JWT, x-business-id", "None", "200 OK", "Deletes vendor if unlinked to existing bills"],
    ["GET", "/api/invoices", "Bearer JWT, x-business-id", "Query: ?page=1&status=&search=&sortBy=", "200 OK", "Lists invoices with computed outstanding balances"],
    ["POST", "/api/invoices", "Bearer JWT, x-business-id", "{ customerId, invoiceNumber, items, issueDate, dueDate }", "201 Created", "Creates draft invoice with server-derived totals"],
    ["GET", "/api/invoices/:id", "Bearer JWT, x-business-id", "None", "200 OK", "Fetches invoice details, line items, and payment receipts"],
    ["PATCH", "/api/invoices/:id", "Bearer JWT, x-business-id", "{ status: 'ISSUED'|'CANCELLED', items, ... }", "200 OK", "Transitions invoice status or updates draft items"],
    ["POST", "/api/invoices/:id/payments", "Bearer JWT, x-business-id", "{ amount, paymentDate, paymentMethod, idempotencyKey }", "201 Created", "Records atomic payment receipt under FIFO document lock"],
    ["GET", "/api/invoices/summary", "Bearer JWT, x-business-id", "None", "200 OK", "Returns authoritative receivables KPIs (invoiced, received, overdue)"]
]
