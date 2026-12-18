import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { emptyForm } from "@/lib/validate";
import { PlannerForm } from "./PlannerForm";

const draft = {
  ...emptyForm(),
  origin: "Mumbai",
  destination: "Goa",
  start_date: "2027-01-20",
  end_date: "2027-01-22",
  travelers: "6",
  group_type: "friends" as const,
  budget_tier: "comfort" as const,
  budget: "90000",
  interests: ["Beaches"],
};

describe("PlannerForm", () => {
  it("works before /api/meta answers and sends the requirements with the plan", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    // No meta: a sleeping API host must not block the form.
    render(<PlannerForm submitting={false} onSubmit={onSubmit} initial={draft} today="2027-01-01" />);

    for (let i = 0; i < 4; i++) await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: /your requirements/i })).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: /describe your group/i }), "Beach trip for 6 guys");
    await user.click(screen.getByRole("button", { name: /veg \+ non-veg/i }));
    await user.click(screen.getByRole("button", { name: /veg \+ non-veg/i })); // pressed chips don't add twice
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Create my plan" }));

    const [req, form] = onSubmit.mock.calls[0];
    expect(req.notes).toBe("Beach trip for 6 guys. Mixed veg and non-veg group: every food stop must have good options for both.");
    expect(form.destination).toBe("Goa");
  });
});
