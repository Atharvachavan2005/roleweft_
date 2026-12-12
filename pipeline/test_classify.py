"""Self-check for the rules that decide what shows up. Run: python pipeline/test_classify.py"""
import classify as C

# location: India cities, remote eligibility
assert C.location("Bengaluru, India")["city"] == "Bengaluru"
assert C.location("IND-Bangalore Electronic City - S1")["city"] == "Bengaluru"
assert C.location("Gurgaon | Gurugram Office")["city"] == "Gurugram"
assert C.location("Remote - India")["remote_india"] == "yes"
assert C.location("Remote - APAC")["remote_india"] == "yes"
assert C.location("Remote - US")["remote_india"] == "no"
assert C.location("Remote (EMEA)")["remote_india"] == "no"
assert C.location("Remote")["remote_india"] == "check"
assert C.location("San Francisco, CA")["india"] is False
assert C.location("Remote", True, ["India"])["remote_india"] == "yes"
assert C.location("Remote", True, [])["remote_india"] == "yes"            # Himalayas: no restriction = worldwide
assert C.location("Remote", True, ["United States"])["remote_india"] == "no"
assert not C.keep_location(C.location("London, UK"))
assert C.location("Hybrid - Pune")["mode"] == "Hybrid"
assert C.location("Indiana - Remote")["remote_india"] == "no"
assert C.location("Remote - FL; Remote - GA")["remote_india"] == "no"
assert C.location("Remote - Washington D.C.")["remote_india"] == "no"
assert C.location("Remote, KA, IN")["remote_india"] == "check"   # IN = India here, never treated as a US state
assert C.role("Sr. Account Executive, AI & HPC") is None
assert C.role("Legal Expert (US Law), AI Evaluation") is None
assert C.level("Product Manager") == "Mid"
assert C.level("Engineering Manager") == "Lead+"

# roles: tech kept, non-tech dropped, specific beats generic
assert C.role("Senior Machine Learning Engineer") == "AI / ML"
assert C.role("Data Scientist II") == "AI / ML"
assert C.role("Senior Data Engineer") == "Data"
assert C.role("Site Reliability Engineer") == "DevOps / Cloud"
assert C.role("Full Stack Developer (React)") == "Full Stack"
assert C.role("Frontend Engineer") == "Frontend"
assert C.role("Backend Engineer, Payments") == "Backend"
assert C.role("Android Engineer") == "Mobile"
assert C.role("SDET") == "QA / Test"
assert C.role("Software Engineer") == "Software Engineering"
assert C.role("Member of Technical Staff") == "Software Engineering"
assert C.role("Sales Engineer") == "Software Engineering"
assert C.role("Account Executive") is None
assert C.role("Senior Account Program Manager, EMEAI Creative Operations") is None
assert C.role("Technical Recruiter") is None
assert C.role("Financial Analyst") is None
assert C.role("Chat Support Specialist") is None
assert C.role("Travel Agent") is None
assert C.role("Product Manager, Growth") == "Product & Design"

# levels
assert C.level("Software Engineering Intern") == "Intern"
assert C.level("Staff Software Engineer") == "Lead+"
assert C.level("Senior Backend Engineer") == "Senior"
assert C.level("SDE-1") == "Entry"
assert C.level("Software Engineer") == "Mid"

# years, skills, trust
assert C.years("You have 3-5 years of experience") == "3–5 yrs"
assert C.years("5+ years building systems") == "5+ yrs"
assert C.years("over 100 years of history") is None
sk = C.skills("Backend Engineer (Go)", "We use Go, Kafka, PostgreSQL and AWS. Python is a plus.")
assert {"Go", "Kafka", "PostgreSQL", "AWS", "Python"} <= set(sk), sk
assert "Go" not in C.skills("Engineer", "you will go to the office and go-to-market")
assert "Java" not in C.skills("Engineer", "JavaScript and TypeScript")
assert C.suspicious("ABC Staffing Solutions", "")
assert C.suspicious("X", "Commission-only role, contact us on Telegram")
assert not C.suspicious("Stripe", "Build payments infrastructure")
assert C.plain("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;") == "Hello & welcome"
print("classify: all checks passed")
