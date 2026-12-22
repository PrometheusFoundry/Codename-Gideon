# Files waiting to move into .claude/

Remote tools can't write to `.claude/`, so these files wait here. To install them, run this from Git Bash in the repo root:

    mkdir -p .claude/skills/verify .claude/skills/steward
    cp docs/proposed-claude-files/skills/verify/SKILL.md .claude/skills/verify/
    cp docs/proposed-claude-files/skills/steward/SKILL.md .claude/skills/steward/
    cp docs/proposed-claude-files/approvals.yml .claude/approvals.yml
    mkdir -p .claude/hooks
    cp docs/proposed-claude-files/hooks/on-stop.sh .claude/hooks/on-stop.sh
    cp docs/proposed-claude-files/settings.json .claude/settings.json   # deny rules + Stop hook; read when Claude starts from the repo root

After that, this folder can be deleted. The skills and approvals are described in `docs/integrations/claude-dev-blog-practices.md`; `settings.json` and `hooks/on-stop.sh` in `docs/integrations/claude-dev-rethinking-best-practices.md`. `settings.json` changes permissions for every session started in this repo: read it before copying.
