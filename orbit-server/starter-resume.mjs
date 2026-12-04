// The starter resume (built from the public portfolio, no phone or address). Used until the owner saves their own.
// Generated from site/static/orbit/starter-resume.json; keep the two in step.
export default {
  "name": "Somesh Shukla",
  "headline": "Full-Stack Software Developer | Java, Spring Boot, React, AI Agents",
  "contact": [
    "Indore, India (remote)",
    "aicoworkerr.si",
    "github.com/shuklasomesh",
    "linkedin.com/in/somesh-shuklaa"
  ],
  "summary": "Full-stack software developer who owns features from the database to the deploy. I build Java and Spring Boot backends for payments, bookings and private data, React and Next.js front ends, and AI agents and automations that run inside live products. B.Tech in Computer Science and Engineering (2026). Products I built or run are live today, with tests behind them.",
  "skills": [
    {
      "label": "Backend",
      "items": "Java, Spring Boot, Spring Data JPA, Hibernate, Spring Security (JWT, OAuth2), REST APIs, OpenAPI, Node.js, Python, FastAPI"
    },
    {
      "label": "Frontend",
      "items": "React, Next.js, TypeScript, JavaScript, responsive web apps, dashboards"
    },
    {
      "label": "Databases",
      "items": "PostgreSQL, SQL, Redis, pgvector, schema design, Flyway migrations, query tuning"
    },
    {
      "label": "AI",
      "items": "LLM features, AI agents with tool calling, RAG, Spring AI, LangChain, LangGraph, Gemini, Hugging Face, XGBoost, ONNX, evals"
    },
    {
      "label": "Automation",
      "items": "n8n, viaSocket, Python automation, webhooks, Gmail API, WhatsApp Business API"
    },
    {
      "label": "DevOps and quality",
      "items": "Docker, Linux, Nginx, AWS (EC2, S3, IAM), GitHub Actions, JUnit, Mockito, Vitest, Playwright"
    }
  ],
  "experience": [
    {
      "id": "e1",
      "role": "Software Engineer (intern, then full-time)",
      "org": "Saffroot Technologies LLP, remote",
      "when": "May 2026 - Present",
      "bullets": [
        "Build and run AcuNexa, a live three-sided training marketplace (Spring Boot, PostgreSQL, Next.js, Docker, AWS), from architecture with the product manager to deploys.",
        "Trainer matching engine: hard constraints first, then weighted scoring across ten dimensions, with versioned and audited rules.",
        "Razorpay payments with server-side pricing, signature verification and idempotent webhooks, so a retried event never books twice.",
        "671 backend tests and 97 frontend tests; redesigned the company website on a new design system."
      ]
    },
    {
      "id": "e2",
      "role": "Founder and Developer",
      "org": "ShikshaSync (registered MSME)",
      "when": "Live",
      "bullets": [
        "School platform used every day by a government school with 200+ students: biometric attendance, WhatsApp alerts to parents, Gemini study tools in Hindi and English, government reports.",
        "Spring Boot backend with about 50 REST controllers, Next.js front end, PostgreSQL, AWS EC2 behind Nginx."
      ]
    },
    {
      "id": "e3",
      "role": "Web Developer Intern",
      "org": "ProtonsHub",
      "when": "Jun 2025 - Sep 2025",
      "bullets": [
        "Web application features as part of a development team, including Task Flow Pro, a team task manager."
      ]
    }
  ],
  "projects": [
    {
      "id": "p1",
      "name": "Teamvow (teamvow.embarko.app)",
      "text": "Work-visibility app with five tool-calling AI agents that turn spoken updates into reports and check them against real commits, tasks and meetings. Node.js, SQLite, Slack API."
    },
    {
      "id": "p2",
      "name": "DharmSetu (client)",
      "text": "Backend delivered on a fixed deadline with 25% lower query latency (Spring Boot, PostgreSQL, AWS)."
    },
    {
      "id": "p3",
      "name": "Automation Galaxy",
      "text": "Live n8n automation studio led by a recruitment engine, with Gemini for the AI steps."
    },
    {
      "id": "p4",
      "name": "Photoalbum (open source)",
      "text": "Event photo albums with semantic search (SigLIP 2, pgvector), a FastAPI model worker and an evaluation harness."
    },
    {
      "id": "p5",
      "name": "somesh-bot (open source)",
      "text": "Grounded portfolio assistant that answers only from profile data, with 17 tests."
    }
  ],
  "education": [
    {
      "degree": "B.Tech, Computer Science and Engineering",
      "school": "Acropolis Institute of Technology and Research, Indore",
      "when": "2022 - 2026"
    }
  ],
  "certs": "Oracle Cloud Infrastructure 2024 AI Foundations Associate · AWS Cloud Computing and DevOps Workshop · Spring Boot (Udemy)"
};
