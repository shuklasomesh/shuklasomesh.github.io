// The starter resume (built from the public portfolio, no phone, mail or address). Used until the owner saves their own.
// Generated from site/static/orbit/starter-resume.json; keep the two in step.
export default {
  "name": "Somesh Shukla",
  "headline": "Software Engineer | Java, Spring Boot, Next.js, AI Agents",
  "contact": [
    "Indore, India (open to relocate)",
    "somesh.aicoworkerr.si",
    "github.com/shuklasomesh"
  ],
  "summary": "Software engineer who builds AI products and the backends behind them, from the database to the live release. Three products are online today: aicoworkerr, AI agents that wait for a person's approval; ShikshaSync, a school platform used by a government school with 200+ students; and AcuNexa, a training marketplace with payments and 671 backend tests. B.Tech in Computer Science and Engineering, 2026.",
  "skills": [
    {
      "label": "Languages",
      "items": "Java, JavaScript, TypeScript, Python, SQL, C++"
    },
    {
      "label": "Backend",
      "items": "Spring Boot, Spring MVC, Spring Security, Spring Data JPA, Hibernate, Node.js, FastAPI, REST APIs, OpenAPI, JWT, OAuth2, webhooks, microservices"
    },
    {
      "label": "AI",
      "items": "LLM applications, AI agents, tool calling, multi-agent systems, MCP, RAG, embeddings, prompt engineering, evals and guardrails, Claude, Gemini, Spring AI, LangChain, LangGraph"
    },
    {
      "label": "Frontend",
      "items": "React, Next.js, HTML, CSS, responsive design"
    },
    {
      "label": "Databases",
      "items": "PostgreSQL, pgvector, MySQL, SQLite, Redis, Supabase, schema design, indexing, query optimization, Flyway"
    },
    {
      "label": "Cloud and quality",
      "items": "AWS, EC2, S3, IAM, Cloudflare Workers, Docker, Nginx, Linux, Git, GitHub Actions, CI/CD, JUnit, Mockito, Vitest, Playwright"
    },
    {
      "label": "Integrations",
      "items": "Razorpay payments, WhatsApp Business API, Gmail API, Slack API, n8n, viaSocket"
    }
  ],
  "experience": [
    {
      "id": "e1",
      "role": "Software Engineer",
      "org": "Walkover, Indore",
      "when": "Present",
      "bullets": [
        "Product engineering at a software company in Indore."
      ]
    },
    {
      "id": "e2",
      "role": "Founder and Developer",
      "org": "aicoworkerr (aicoworkerr.si)",
      "when": "2026 - Present",
      "bullets": [
        "Build AI agents with tool calling that find people asking for a service, write mails and articles, and prepare job applications. Nothing goes out until a person approves the exact words.",
        "Backend on Cloudflare Workers with a SQL database, scheduled jobs, OAuth2 connections to Gmail and LinkedIn, and an MCP server.",
        "Made sending safe to interrupt: every mail is recorded before it goes, so a lost connection never sends it twice.",
        "Code checks each AI text for unknown numbers, links and claims before a person sees it, backed by automated tests."
      ]
    },
    {
      "id": "e3",
      "role": "Founder and Developer",
      "org": "ShikshaSync (shikshasync.in, registered MSME)",
      "when": "Live",
      "bullets": [
        "School platform in Hindi and English, used by a government school with 200+ students and 10+ teachers: attendance, messages to parents, timetables, class tests and government reports.",
        "Java and Spring Boot backend with about 50 REST controllers, PostgreSQL and role-based access, Next.js front end, deployed on AWS EC2 behind Nginx.",
        "Connected a fingerprint attendance machine that would not talk to the server: read the raw network traffic, found that it could not use DNS, and changed the server to fit.",
        "Parent alerts through the WhatsApp Business API and study help with Gemini."
      ]
    },
    {
      "id": "e4",
      "role": "Freelance Software Developer",
      "org": "Saffroot Technologies LLP, remote (AcuNexa, acunexa.com)",
      "when": "May 2026 - Present",
      "bullets": [
        "Built AcuNexa end to end, a live training marketplace for institutions and trainers: Java, Spring Boot, PostgreSQL, Next.js, Docker, AWS EC2.",
        "Razorpay payments with server-side prices, signature checks and idempotent webhooks, so a repeated event never books twice.",
        "Trainer matching with hard rules first and then weighted scoring across ten dimensions.",
        "671 backend tests with JUnit and MockMvc, and 97 frontend tests with Vitest."
      ]
    },
    {
      "id": "e5",
      "role": "Web Developer Intern",
      "org": "ProtonsHub",
      "when": "Jun 2025 - Sep 2025",
      "bullets": [
        "Built web application features in a development team, including Task Flow Pro, a team task manager."
      ]
    },
    {
      "id": "e6",
      "role": "Chairperson",
      "org": "Computer Society of India (CSI) student chapter, Acropolis",
      "when": "During B.Tech",
      "bullets": [
        "Led 30 volunteers through more than 5 technical events, and organized the Prayatna 2.0 National Hackathon with 200+ participants from 30+ institutions."
      ]
    }
  ],
  "projects": [
    {
      "id": "p1",
      "name": "Teamvow (teamvow.embarko.app)",
      "text": "Five tool-calling AI agents that turn spoken updates into team reports and check them against real commits, tasks and meetings. Node.js, SQLite, Slack API."
    },
    {
      "id": "p2",
      "name": "Photoalbum (open source)",
      "text": "Event photo albums with search by meaning: image embeddings in PostgreSQL with pgvector, a FastAPI model worker, Spring Boot and an evaluation harness."
    },
    {
      "id": "p3",
      "name": "DharmSetu (dharmsetu.org.in, client work)",
      "text": "Spring Boot backend on PostgreSQL and AWS, delivered on a fixed date with 25% lower query latency through indexing and query tuning."
    },
    {
      "id": "p4",
      "name": "TicketFlow AI",
      "text": "REST API that routes support tickets with Spring AI, in Java and Spring Boot with JUnit and Mockito tests and OpenAPI documentation."
    }
  ],
  "education": [
    {
      "degree": "B.Tech, Computer Science and Engineering",
      "school": "Acropolis Institute of Technology and Research, Indore",
      "when": "2022 - 2026"
    }
  ],
  "certs": "Oracle Cloud Infrastructure 2024 AI Foundations Associate, Spring Boot (Udemy), AWS Cloud Computing and DevOps Workshop. 2nd place, Admivo National Hackathon. Paper in IJIRT: Gamified Constitutional Literacy"
};
