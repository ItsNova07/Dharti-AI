# Dharti-AI

KrishiFlow-AI/
│
├── frontend/
│   └── src/
│       ├── admin/                 # Member 1
│       ├── components/            # Member 1
│       ├── operator/              # Member 4
│       ├── farmer-simulator/      # Member 4
│       └── services/
│
├── backend/
│   ├── main.py                    # Member 2
│   ├── database.py                # Member 2
│   ├── models/                    # Member 2
│   ├── schemas/                   # Member 2
│   ├── routers/
│   │   ├── farmers.py             # Member 2
│   │   ├── bookings.py            # Member 2
│   │   ├── machines.py            # Member 2
│   │   ├── billing.py             # Member 2
│   │   ├── payments.py            # Member 2
│   │   ├── field_jobs.py          # Member 4
│   │   ├── tools.py               # Member 4
│   │   ├── diesel.py              # Member 4
│   │   └── maintenance.py         # Member 4
│   │
│   └── intelligence/              # Member 3 (You)
│       ├── voice_agent.py
│       ├── booking_extractor.py
│       ├── scheduler.py
│       ├── recovery_agent.py
│       ├── anomaly_detection.py
│       ├── automation.py
│       ├── assistant.py
│       └── routes.py
│
├── data/                          # Member 3
│   ├── generate_data.py
│   └── seed_data.py
│
├── docs/
├── requirements.txt
├── .env.example
└── README.md
