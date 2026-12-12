import unittest
from types import SimpleNamespace
from unittest.mock import patch

import groq_client


class GroqClientTests(unittest.TestCase):
    def test_sends_question_to_groq_without_exposing_key_in_reply(self):
        response = SimpleNamespace(
            status_code=200,
            json=lambda: {"choices": [{"message": {"content": "Salut, Monsieur."}}]},
        )
        with patch.object(groq_client.requests, "post", return_value=response) as post:
            reply = groq_client.ask_groq("salut", "gsk_test_key")

        self.assertEqual(reply, "Salut, Monsieur.")
        self.assertEqual(
            post.call_args.kwargs["headers"]["Authorization"],
            "Bearer gsk_test_key",
        )
        self.assertNotIn("gsk_test_key", reply)

    def test_reports_invalid_key_and_rate_limit(self):
        with self.assertRaises(groq_client.GroqAPIError):
            groq_client.ask_groq("salut", "invalid")

        response = SimpleNamespace(status_code=429)
        with patch.object(groq_client.requests, "post", return_value=response):
            with self.assertRaisesRegex(groq_client.GroqAPIError, "quota"):
                groq_client.ask_groq("salut", "gsk_test_key")

    def test_api_actions_remain_available_without_an_ai_model(self):
        import server

        with patch.object(server, "run_action", return_value=True) as run_action:
            result = server.app.test_client().post(
                "/api/action",
                json={"action": "firefox"},
            )

        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json["action"], "firefox")
        run_action.assert_called_once_with("firefox")


if __name__ == "__main__":
    unittest.main()
