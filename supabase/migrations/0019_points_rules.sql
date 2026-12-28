-- Extra ways to earn points, so rules can grow without changing the ledger shape.
alter type ledger_source add value if not exists 'confident_first';
alter type ledger_source add value if not exists 'streak_day';
alter type ledger_source add value if not exists 'course_complete';
