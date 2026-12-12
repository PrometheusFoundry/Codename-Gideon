# Files waiting to move into .claude/

Remote tools can't write to `.claude/`, so these three files wait here. To install them, run this from Git Bash in the repo root:

    mkdir -p .claude/skills/verify .claude/skills/steward
    cp docs/proposed-claude-files/skills/verify/SKILL.md .claude/skills/verify/
    cp docs/proposed-claude-files/skills/steward/SKILL.md .claude/skills/steward/
    cp docs/proposed-claude-files/approvals.yml .claude/approvals.yml

After that, this folder can be deleted. The files are described in `docs/integrations/claude-dev-blog-practices.md`.
