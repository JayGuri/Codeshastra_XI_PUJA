from datetime import date

from app.schemas import DayOutlineDraft, OutlineDraft, TripRequest
from app.services import prompts

NOTES = "6 guys aged 21+. Mixed veg and non-veg group: every meal spot must serve both. Not into museums."
REQ = TripRequest(origin="Mumbai", destination="Goa", start_date=date(2027, 1, 20), end_date=date(2027, 1, 22),
                  travelers=6, group_type="friends", budget_tier="comfort", budget=90000,
                  interests=["Nightlife", "Beaches"], notes=NOTES)
PLAN = OutlineDraft.model_construct(title="t", summary="s", lodging=[],
                                    days=[DayOutlineDraft(day=n, theme="x", area="y") for n in (1, 2, 3)])


def test_notes_are_binding_requirements_not_reference_data():
    """The system prompt says to ignore instructions inside <data>, so notes must not be fenced there."""
    for text in (prompts.outline(REQ, "India", None, {}), prompts.day(REQ, "India", PLAN, 2, None, None, 3000)):
        assert NOTES in text
        assert "<data name='traveller notes'>" not in text
        assert "MUST" in text.split(NOTES)[0][-300:]  # labelled as mandatory right before the notes


def test_day_prompt_rechecks_requirements_and_varies_meals():
    text = prompts.day(REQ, "India", PLAN, 2, None, None, 3000, used=["Fisherman's Wharf"])
    assert text.rstrip().endswith(NOTES) or "check every item" in text.lower()
    assert "Fisherman's Wharf" in text and "different" in text.lower()
