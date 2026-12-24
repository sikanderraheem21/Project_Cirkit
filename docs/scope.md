# Cirkit: project scope

> This is the report Team QuadCore submitted for the hackathon (`Team_QuadCore_Cirkit_Report.pdf`, 2 pages),
> copied to Markdown on 2026-12-24. The wording is the report's. Only spacing and line-break hyphens from
> the PDF were fixed. Our own notes are at the end, under "Notes on this copy".
>
> - What we have built against this scope: [requirements.md](requirements.md)
> - How we build it (stack, screens, data model, milestones): [brief.md](brief.md)

A free electronics learning platform for young people in underserved communities

Repo link: https://github.com/sikanderraheem21/Project_Cirkit

## 1. Initial product concept

Cirkit is a free, not-for-profit learning platform that helps young people turn their own ideas into working electronics projects. A student describes what they want to build in plain words, for example "an alarm that tells us when the water tank is full". Cirkit then guides them through planning the parts, learning how each component works, wiring the circuit, writing the code and testing it in a simulator, before they build it with real parts.

We believe learning to build technology should be open to every child, not only to those who can afford labs, kits and coaching. Cirkit is designed to work even where there is little or no internet, and it brings in the wider community: volunteers who teach for free, and people who donate used electronic components. The concept fits three Global Shapers impact areas (Reskilling for the Future, Creating Inclusive Communities and Protecting the Planet) and supports UN Sustainable Development Goals 4, 5 and 9.

For the hackathon we are building a prototype with one board (Arduino Uno), about 15 components, five starter projects based on local problems, and the full AI agent loop working on one project.

## 2. Problem our product aims to solve

Article 25-A of Pakistan's Constitution promises free and compulsory education to all children aged five to sixteen, yet many are still out of school, especially girls and children in rural areas. Those in school rarely get practical science and technology learning. To build even a simple electronic device, a student needs:

- a lab or equipment, which most government and low-fee schools do not have;
- electronic components, which are expensive for low-income families;
- a teacher who understands electronics, which many schools lack;
- learning material in a language they understand, while most of it is in English;
- a device and an internet connection, which many communities do not have.

As a result, young people with good ideas for local problems, such as water wastage, street flooding or power cuts, have no way to build them. At the same time, working electronic parts are thrown away as e-waste every day.

## 3. Target audience

**Primary users** are secondary school students in government and low-fee schools and in rural and low-income communities, with a particular focus on girls. Many of them share a phone or have no device or internet access at all.

**Supporting users** make the platform work for them:

- Volunteer mentors: engineers, university students and hobbyists who want to teach for free.
- Donors: individuals, university labs, repair shops and companies with used, working components.
- Partners: education NGOs, school networks and company CSR programmes that help fund and run hubs.

## 4. Proposed solution and how it will use AI

Cirkit has four main parts:

- **Virtual lab:** students wire, code and test circuits in a simulator. The simulator (the open-source avr8js) runs on the device itself, so it works without internet once installed.
- **Volunteer mentors:** verified volunteers answer questions, review projects and run group classes for free.
- **Parts Bank:** donated components are tested by volunteers, sorted into kits and sent to schools and community hubs.

**How it uses AI.** Cirkit uses a small team of AI agents, each with one job, working together with real tools:

- A planning agent turns the student's idea into clear requirements, at the right level for that student.
- A parts agent chooses components from our verified library only, preferring cheap, local or donated parts.
- A design agent drafts the wiring and the code.
- A test agent runs the circuit in the simulator with different inputs, such as dry and wet soil. When a test fails, it finds the cause, fixes it and tests again until the design works. This is what makes Cirkit different: the AI checks its own design before a student spends money on parts.
- A safety agent checks every design, for example that it uses low voltage and stays within current limits.
- A tutor agent explains each step in simple English or Urdu. In "Guide me" mode, students do the wiring themselves and the agent only gives hints, so the learning stays with them.
- A matching agent pairs Parts Bank donations with what each school needs and suggests substitutes when a part is missing, re-testing the circuit with the new part.

---

## Notes on this copy

These are not part of the report.

- Section 4 says "four main parts" but lists three (Virtual lab, Volunteer mentors, Parts Bank). The fourth is not named in the PDF.
- The last paragraph of section 1 is the hackathon prototype. Sections 1 to 4 as a whole describe the full product, which is bigger. [requirements.md](requirements.md) marks each requirement with a milestone, or "Later" when it is outside the prototype.
- Places where the report and [brief.md](brief.md) differ are listed under "Open questions" in [requirements.md](requirements.md).
