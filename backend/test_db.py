import os
import tempfile
import unittest

import db


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        db.DB_PATH = os.path.join(self.tmp.name, "t.db")
        db.init_db()

    def tearDown(self):
        self.tmp.cleanup()

    def add(self, name, amount=500, **kw):
        return db.add_credit(name, "Jeans", amount, **kw)

    def test_new_customer_needs_confirmation(self):
        self.assertEqual(self.add("Mamta")["reason"], "NEW_CUSTOMER")
        self.assertEqual(db.get_balance("Mamta")["reason"], "NOT_FOUND")

    def test_save_and_balance(self):
        self.add("Mamta", create_customer=True)
        self.assertEqual(self.add("mamta", 200)["customer_balance_due"], 700)
        result = db.get_balance("MAMTA")
        self.assertEqual(result["customer_balance_due"], 700)
        self.assertIsNone(result["family_balance_due"])

    def test_retry_saves_once(self):
        a = self.add("Mamta", create_customer=True, request_id="r1")
        b = self.add("Mamta", create_customer=True, request_id="r1")
        self.assertEqual(a, b)
        with self.assertRaises(db.LedgerError):
            self.add("Mamta", 900, request_id="r1")

    def test_duplicates(self):
        first = self.add("Rahul Sharma", create_customer=True)
        self.add("Rahul Kumar", create_customer=True)
        result = self.add("Rahul", 100)
        self.assertEqual(result["reason"], "DUPLICATE_NAME")
        self.assertEqual(db.get_balance(customer_id=first["customer_id"])["customer_balance_due"], 500)
        chosen = self.add("Rahul", 100, customer_id=first["customer_id"])
        self.assertEqual(chosen["customer_balance_due"], 600)

    def test_family(self):
        a = self.add("Mamta", 500, create_customer=True)
        b = self.add("Aarohi", 300, create_customer=True)
        db.link_family("Family A", [a["customer_id"], b["customer_id"]], True)
        result = db.get_balance("Mamta")
        self.assertEqual((result["customer_balance_due"], result["family_balance_due"]), (500, 800))

    def test_invalid(self):
        for amount in (0, -5, "500", True, float("nan"), float("inf"), 0.001):
            with self.assertRaises(db.LedgerError):
                self.add("Mamta", amount, create_customer=True)
        with self.assertRaises(db.LedgerError):
            db.add_credit("", "Jeans", 5)


if __name__ == "__main__":
    unittest.main()
