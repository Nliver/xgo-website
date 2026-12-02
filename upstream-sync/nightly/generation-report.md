# Nightly documentation review

Mode: model
Generator version: 1.1.0
Source changes: 5
Generated candidates: 0
Failures: 5

## Source changes

### goplus/builder at ff00add1d599c738db1fff06c2f143b9bffb5dd1

Affected pages: 2
Unmapped source files: gui/src/components/editor/editor-state.ts, gui/src/components/editor/history.test.ts, gui/src/components/editor/sprite/pivot-collision-editor/PivotCollisionEditor.test.ts, gui/src/components/editor/sprite/pivot-collision-editor/PivotCollisionEditor.vue, gui/src/components/editor/sprite/pivot-collision-editor/collider.test.ts, gui/src/components/editor/sprite/pivot-collision-editor/collider.ts, gui/src/components/ui/icons/UIIcon.vue, gui/src/components/ui/icons/collider-auto.svg, gui/src/components/ui/icons/collider-capsule.svg, gui/src/components/ui/icons/collider-circle.svg, gui/src/components/ui/icons/collider-rect.svg, gui/src/models/AGENTS.md, gui/src/models/common/file.ts, gui/src/models/common/test.ts, gui/src/models/course-project.test.ts, gui/src/models/guided-course/project.ts, gui/src/models/playground-course/asset-name.ts, gui/src/models/playground-course/image.ts, gui/src/models/playground-course/project.ts, gui/src/models/playground-course/video.ts, gui/src/models/project.ts
- 06ac4095972a00d449e898213bbe33749e7da277 feat(models): support Guided and Playground course projects (#3848)
- ff00add1d599c738db1fff06c2f143b9bffb5dd1 feat(gui): add sprite collision shape selection in developer mode (#3873)

### goplus/reflectx at 431f42452aaad61ae1b0558d4116582b325d5e48

Affected pages: 0
Unmapped source files: cmd/icall_gen/_data/icall.go, icall/doc.go, icall/icall1024/icall.go, icall/icall10240/icall.go, icall/icall2048/icall.go, icall/icall20480/icall.go, icall/icall4096/icall.go, icall/icall512/icall.go, icall/icall8192/icall.go, icall/pc_other.go, icall/pc_wasm.go, internal/icall512/icall.go, methodof_icall.go, methodof_icall_wasm_test.go
- b57c8cd53d715eed9e21c8512ce1a3381587860d fix: keep wasm icall entries outside the GC heap address range
- 83233ae46a73b6ced26ecc53e7564119c3c440f5 docs: clarify icall entry usage and preserve generated output
- 431f42452aaad61ae1b0558d4116582b325d5e48 Merge pull request #133 from visualfc/fix/wasm-icall-gc

### goplus/spx at 647fc46812bb5d221af251cdc4750796862d9d46

Affected pages: 12
Unmapped source files: game_load_test.go, internal/engine/coroutine/batch.go, pkg/ispx/internal/pkg/github.com/goplus/spx/v4/export.types, runtime_events_test.go, runtime_test.go, sound_test.go, sprite.go, sprite_clone.go, sprite_clone_test.go, sprite_sync.go
- 647fc46812bb5d221af251cdc4750796862d9d46 fix(clone): preserve parent execution before clone handlers (#2283)

### goplus/xgolsw at 41e6bbbcf183f074ae21b305803f22d8a6b53334

Affected pages: 2
Unmapped source files: cmd/pkgdatagen/generate_test.go, cmd/pkgdatagen/generate_unix_test.go, index.d.ts, internal/analysis/analysis_test.go, internal/analysis/ast/astutil/util_test.go, internal/analysis/ast/inspector/traversal_test.go, internal/analysis/passes/inspect/inspect_test.go, internal/analysis/protocol/analysis_test.go, internal/server/code_action_test.go, internal/server/command.go, internal/server/completion.go, internal/server/completion_enum_test.go, internal/server/completion_property.go, internal/server/completion_resolve.go, internal/server/completion_resolve_test.go, internal/server/completion_type_test.go, internal/server/definition.go, internal/server/diagnostic.go, internal/server/document.go, internal/server/format.go, internal/server/format_test.go, internal/server/highlight.go, internal/server/hover.go, internal/server/hover_test.go, internal/server/implementation.go, internal/server/initialize.go, internal/server/inlay_hint.go, internal/server/input_slot_test.go, internal/server/message_error_test.go, internal/server/property_test.go, internal/server/reference.go, internal/server/rename.go, internal/server/semantic_token.go, internal/server/server.go, internal/server/server_test.go, internal/server/signature.go, internal/server/signature_test.go, internal/server/spx_completion_test.go, internal/server/symbol_definition.go, internal/server/unit_test.go, internal/server/value_context_test.go, main_test.go, protocol/protocol.go, protocol/protocol_test.go, xgo/project_test.go, xgo/xgoutil/call_signature_test.go, xgo/xgoutil/enclosing_test.go, xgo/xgoutil/struct_test.go
- 934d9175301cbe2d9f110320157e71e031bb45c1 docs: describe LSP handlers and protocol types (#451)
- f04b057ce6e5c4768cf477afe5398e132b92d3cb perf: resolve completion documentation on demand (#450)
- 41e6bbbcf183f074ae21b305803f22d8a6b53334 fix: decode workspace edits and expand unit test coverage (#452)

### xgo-dev/llgo at 711a1ca2d7b4ed58b486b15877d1fe10dfcd901d

Affected pages: 2
Unmapped source files: internal/build/simd_layout_test.go, runtime/abi/map.go, runtime/internal/lib/reflect/type.go, runtime/internal/runtime/map.go, ssa/abi/map.go, ssa/datastruct.go, ssa/di.go, ssa/simd_test.go, ssa/vector_layout_test.go, ssa/vector_map.go, test/simd/README.md, test/simd/map_test.go, test/simd/native_layout_llgo_test.go, test/simd/wide_amd64_test.go
- 767f6633ca6b8baa2a53ba12befeb8579c0140c1 simd: support native vectors as map values
- 3259f6085ef4ba4b6d51436b0cb5a3c8d0e6a158 runtime: preserve mutable indirect keys when cloning maps
- 1de1558fc6e5d2a443e5bfe7af82242f9e0db122 runtime: align the reflect map layout check with indirect element storage
- 01850c74d49d337480ca13f17ed949ebb49aae01 reflect: report incomparable SIMD map keys before layout checks
- d7018d3ea9af208822f42c3771547369d137ffd1 reflect: preserve MapOf panic order for a nil element type
- 711a1ca2d7b4ed58b486b15877d1fe10dfcd901d Merge pull request #3267 from xgo-dev/codex/simd-map-values-20261129

## Generation failures

- goplus/builder: LLM request failed (401).
- goplus/reflectx: LLM request failed (401).
- goplus/spx: LLM request failed (401).
- goplus/xgolsw: LLM request failed (401).
- xgo-dev/llgo: LLM request failed (401).

## Required human review

- [ ] Verify every changed claim against the cited commit and source or test path
- [ ] Run affected documentation and example checks
- [ ] Confirm English and Chinese pages, metadata, and navigation together
- [ ] Merge only after technical and editorial review
