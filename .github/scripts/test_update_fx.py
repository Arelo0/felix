import unittest, datetime
from update_fx import candidate, validate
class ExchangeRateTests(unittest.TestCase):
    now=datetime.datetime(2026,12,12,3,15,tzinfo=datetime.timezone.utc)
    data={"base":"CNY","quote":"JPY","rate":24.18,"date":"2026-12-11"}
    def test_first(self):
        self.assertEqual(candidate(self.data,{},self.now)["rate"],24.18)
    def test_unchanged(self):
        self.assertIsNone(candidate(self.data,validate(self.data,self.now.date()),self.now))
    def test_invalid(self):
        for patch in ({"rate":0},{"rate":float("nan")},{"base":"USD"},{"date":"2026-12-13"},{"date":"2025-01-01"}):
            with self.assertRaises(ValueError): candidate({**self.data,**patch},{},self.now)
    def test_older(self):
        with self.assertRaises(ValueError): candidate(self.data,{"date":"2026-12-12"},self.now)
