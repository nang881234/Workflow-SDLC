# Workflow-SDLC (đã chuyển)

Repo này ngừng dùng từ 03/12/2026.

Skill, plugin và marketplace `sdlc-internal` của Product Design One Mount (gồm prism-design, oneu-design-system, creative-web) nay nằm ở repo:

**https://github.com/nang881234/om-skill-library**

Nếu máy bạn đã thêm marketplace từ repo này, gỡ ra rồi thêm lại từ repo mới:

```text
/plugin marketplace remove sdlc-internal
/plugin marketplace add nang881234/om-skill-library
/plugin install prism-design@sdlc-internal
```

Repo dự án nào đang trỏ tới `nang881234/Workflow-SDLC` trong `.claude/settings.json` thì sửa `repo` thành `nang881234/om-skill-library`.

Lịch sử các bản cũ vẫn xem được trong git log của repo này.
