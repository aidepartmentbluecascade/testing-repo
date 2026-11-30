"""Curriculum fidelity and live HTTP contracts for the AI roadmap."""
import json
from pathlib import Path
import re
import sys
import threading
import unittest
from urllib import error, request
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import PortalServer, TutorService

EXPECTED = [
    ("llm", "LLM (Large Language Models)", [
        "Tokenization", "Transformer Architecture", "Self-Attention", "Context Windows",
        "KV Cache", "Temperature and Top-p", "System Prompts", "Few-shot Prompting",
        "Chain of Thought", "Reasoning Models", "Structured Outputs", "Prompt Caching",
        "Token Pricing", "Hallucinations", "Multimodal Inputs", "Fine-tuning with LoRA",
        "QLoRA", "Quantization", "Distillation", "Open vs Closed Models",
    ]),
    ("rag", "RAG (Retrieval-Augmented Generation)", [
        "Embeddings", "Cosine Similarity", "Chunking Strategies", "Vector Databases",
        "pgvector", "HNSW Indexes", "Metadata Filtering", "BM25 Keyword Search",
        "Hybrid Search", "Reranking", "Query Rewriting", "HyDE", "Contextual Retrieval",
        "Parent-Child Chunking", "Document Parsing", "Citations", "GraphRAG", "Agentic RAG",
        "Recall@k", "MRR and nDCG",
    ]),
    ("agents", "AI Agents", [
        "Tool Calling", "The Agent Loop", "ReAct Pattern", "Planning", "Reflection",
        "Short-term Memory", "Long-term Memory", "MCP Servers", "MCP Clients", "Agent Skills",
        "Multi-agent Handoffs", "Orchestrator-Worker Pattern", "LangGraph", "OpenAI Agents SDK",
        "State and Checkpoints", "Human in the Loop", "Context Engineering", "Context Compaction",
        "Stop Conditions", "A2A Protocol",
    ]),
    ("evals", "Evals (AI Evaluation)", [
        "Golden Datasets", "Error Analysis", "LLM as a Judge", "Pairwise Comparison",
        "Rubric Scoring", "Faithfulness", "Answer Relevance", "Context Precision",
        "Tool Call Accuracy", "Trajectory Evals", "Regression Evals in CI", "A/B Testing Prompts",
        "Human Labeling", "Synthetic Test Data", "Tracing", "Langfuse",
        "OpenTelemetry for LLMs", "P95 Latency", "Cost per Request", "User Feedback Loops",
    ]),
    ("system-design", "AI System Design", [
        "Model Routing", "Model Fallbacks", "Semantic Caching", "Prefix Caching",
        "Token Budgets", "Streaming Responses", "Time to First Token", "Throughput vs Latency",
        "Inference Serving with vLLM", "Continuous Batching", "PagedAttention",
        "Speculative Decoding", "GPU vs API Cost", "Batch Inference", "Async Job Pipelines",
        "Provider Rate Limits", "Multi-tenant Design", "RAG vs Fine-tuning",
        "Context Window Management", "Cost Optimization",
    ]),
    ("security", "AI Security", [
        "Prompt Injection", "Indirect Prompt Injection", "Jailbreaks", "OWASP Top 10 for LLMs",
        "Input Guardrails", "Output Validation", "PII Redaction", "Data Leakage",
        "Least-privilege Tools", "Tool Sandboxing", "Secrets Management", "API Key Rotation",
        "Authorization for Agents", "Human Approval for Actions", "Content Moderation",
        "Data Poisoning", "Access Control in RAG", "MCP Server Trust", "Audit Logging",
        "Red Teaming",
    ]),
    ("deployment", "Deployment", [
        "Docker", "Docker Compose", "Kubernetes Basics", "CI/CD Pipelines", "GitHub Actions",
        "Eval Gates in CI", "Environment Configs", "Infrastructure as Code", "Serverless Functions",
        "GPU Instances", "Ollama for Local Models", "Autoscaling", "Load Balancing",
        "Canary Releases", "Feature Flags", "Prompt Versioning", "Model Versioning",
        "Health Checks", "Alerts and Dashboards", "Rollbacks",
    ]),
    ("backend", "Backend", [
        "REST APIs", "HTTP and Status Codes", "Async and Await", "Streaming with SSE",
        "WebSockets", "Authentication with JWT", "OAuth 2.0", "SQL vs NoSQL",
        "Database Indexing", "Transactions and ACID", "Caching with Redis", "Message Queues",
        "Background Jobs", "Rate Limiting", "Idempotency Keys", "Retries with Backoff",
        "File Uploads to S3", "Pagination", "Input Validation with Pydantic",
        "Logging and Monitoring",
    ]),
]


class CurriculumTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((ROOT / "ai-roadmap-data.json").read_text())

    def test_exact_160_titles_and_original_order(self):
        self.assertEqual(self.data["schemaVersion"], 1)
        self.assertEqual(len(self.data["areas"]), 8)
        for number, (area, (aid, title, titles)) in enumerate(zip(self.data["areas"], EXPECTED), 1):
            with self.subTest(area=aid):
                self.assertEqual((area["id"], area["number"], area["title"]), (aid, number, title))
                self.assertEqual([t["title"] for t in area["topics"]], titles)

    def test_each_lesson_has_teaching_example_practice_quiz_and_sources(self):
        questions = set()
        for area in self.data["areas"]:
            self.assertTrue(area["summary"].strip())
            self.assertEqual(len(area["goals"]), 3)
            ids = set()
            for topic in area["topics"]:
                with self.subTest(topic=topic["title"]):
                    self.assertRegex(topic["id"], r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
                    self.assertNotIn(topic["id"], ids)
                    ids.add(topic["id"])
                    self.assertGreater(len(topic["definition"]), 35)
                    self.assertEqual(len(topic["explanation"]), 3)
                    self.assertTrue(all(len(p) > 70 for p in topic["explanation"]))
                    example = topic["example"]
                    for field in ("title", "scenario", "code", "language"):
                        self.assertTrue(example[field].strip())
                    self.assertGreaterEqual(len(example["walkthrough"]), 2)
                    self.assertGreaterEqual(len(topic["pitfalls"]), 2)
                    self.assertGreaterEqual(len(topic["takeaways"]), 3)
                    for field in ("prompt", "solution"):
                        self.assertGreater(len(topic["exercise"][field]), 25)
                    q = topic["quiz"]
                    self.assertEqual(len(q["options"]), 4)
                    self.assertEqual(len(set(q["options"])), 4)
                    self.assertIs(type(q["correct"]), int)
                    self.assertIn(q["correct"], range(4))
                    self.assertGreater(len(q["explanation"]), 30)
                    self.assertNotIn(q["question"], questions)
                    questions.add(q["question"])
                    self.assertGreaterEqual(len(topic["sources"]), 1)
                    for source in topic["sources"]:
                        self.assertTrue(source["title"].strip())
                        url = urlsplit(source["url"])
                        self.assertEqual(url.scheme, "https")
                        self.assertTrue(url.netloc)
                    self.assertNotRegex(json.dumps(topic), r"(?i)lorem ipsum|content coming soon|TODO:|TBD")
        self.assertEqual(len(questions), 160)

    def test_frontend_assets_and_scripts_are_present(self):
        html = (ROOT / "ai-roadmap.html").read_text()
        for asset in re.findall(r'(?:src|href)="(/ai-roadmap[^"#]+)"', html):
            self.assertTrue((ROOT / asset[1:]).is_file(), asset)
        self.assertNotRegex(html, r"\son(?:click|load|error)=")


class PortalRouteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        course = json.loads((ROOT / "course.json").read_text())
        cls.httpd = PortalServer(("127.0.0.1", 0), TutorService(course, "", ""), set())
        cls.port = cls.httpd.server_address[1]
        cls.httpd.allowed_hosts = {f"127.0.0.1:{cls.port}"}
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()
        cls.origin = f"http://127.0.0.1:{cls.port}"

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join(timeout=2)

    def get(self, path):
        return request.urlopen(self.origin + path, timeout=5)

    def test_roadmap_routes_serve_exact_assets_with_correct_types(self):
        cases = [
            ("/ai-roadmap", "ai-roadmap.html", "text/html"),
            ("/ai-roadmap.html", "ai-roadmap.html", "text/html"),
            ("/ai-roadmap.css", "ai-roadmap.css", "text/css"),
            ("/ai-roadmap.js", "ai-roadmap.js", "text/javascript"),
            ("/ai-roadmap-labs.js", "ai-roadmap-labs.js", "text/javascript"),
            ("/ai-roadmap-data.json", "ai-roadmap-data.json", "application/json"),
            ("/ai-roadmap-levels-a.json", "ai-roadmap-levels-a.json", "application/json"),
            ("/ai-roadmap-levels-b.json", "ai-roadmap-levels-b.json", "application/json"),
            ("/learning-level.js", "learning-level.js", "text/javascript"),
            ("/learning-level.css", "learning-level.css", "text/css"),
        ]
        for url, filename, mime in cases:
            with self.subTest(url=url), self.get(url) as response:
                self.assertEqual(response.status, 200)
                self.assertEqual(response.headers.get_content_type(), mime)
                self.assertEqual(response.read(), (ROOT / filename).read_bytes())
                self.assertIn("script-src 'self'", response.headers["Content-Security-Policy"])
                self.assertNotIn("unsafe-inline", response.headers["Content-Security-Policy"])

    def test_homepage_links_and_existing_course_routes(self):
        with self.get("/") as response:
            body = response.read().decode()
            self.assertIn("aiRoadmapCard", body)
            self.assertIn("aiRoadmapNav", body)
            self.assertIn("/ai-roadmap", body)
            self.assertIn("aiLearningLevelHome", body)
            self.assertIn('src="/learning-level.js"', body)
            self.assertIn("script-src 'self'", response.headers["Content-Security-Policy"])
            self.assertIn("style-src 'self'", response.headers["Content-Security-Policy"])
        for url in ("/day1", "/day2", "/day3", "/tableos", "/tableos-architecture", "/ai-backend", "/api/health"):
            with self.subTest(url=url), self.get(url) as response:
                self.assertEqual(response.status, 200)

    def test_no_general_file_serving_or_untrusted_host(self):
        for url in ("/.env", "/server.py", "/ai-roadmap/../server.py", "/ai-roadmap-home.html", "/no-such-file"):
            with self.subTest(url=url), self.assertRaises(error.HTTPError) as caught:
                self.get(url)
            self.assertEqual(caught.exception.code, 404)
        req = request.Request(self.origin + "/ai-roadmap", headers={"Host": "untrusted.example"})
        with self.assertRaises(error.HTTPError) as caught:
            request.urlopen(req, timeout=5)
        self.assertEqual(caught.exception.code, 403)


if __name__ == "__main__":
    unittest.main()
