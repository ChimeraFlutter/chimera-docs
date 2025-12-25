Last login: Sat Oct 18 14:22:45 on ttys132
mac@anonymous ~ % sh <(curl https://create.tauri.app/sh)

% Total    % Received % Xferd  Average Speed   Time    Time     Time  Current
Dload  Upload   Total   Spent    Left  Speed
100 16121  100 16121    0     0  19084      0 --:--:-- --:--:-- --:--:-- 19078
info: downloading create-tauri-app
✔ Project name · XDoc-Typora2
✔ Package name · xdoc-typora2
✔ Identifier · com.xdoc-typora2.app
✔ Choose which language to use for your frontend · TypeScript / JavaScript - (pnpm, yarn, npm, deno, bun)
✔ Choose your package manager · deno
✔ Choose your UI template · Vanilla
✔ Choose your UI flavor · TypeScript

Template created!

Your system is missing dependencies (or they do not exist in $PATH):
╭──────┬──────────────────────────╮
│ Deno │ Visit https://deno.land/ │
╰──────┴──────────────────────────╯

Make sure you have installed the prerequisites for your OS: https://tauri.app/start/prerequisites/, then run:
cd XDoc-Typora2
deno install
deno task tauri android init
deno task tauri ios init

For Desktop development, run:
deno task tauri dev

For Android development, run:
deno task tauri android dev

For iOS development, run:
deno task tauri ios dev

mac@anonymous ~ % deno --version

zsh: command not found: deno
mac@anonymous ~ % source ~/.zshrc
mac@anonymous ~ % deno --version

deno 2.5.4 (stable, release, aarch64-apple-darwin)
v8 14.0.365.5-rusty
typescript 5.9.2
mac@anonymous ~ % cd XDoc-Typora2

mac@anonymous XDoc-Typora2 % deno install

Installed 19 packages in 14s
Reused 0 packages from cache
Downloaded 0 packages from JSR
Downloaded 38 packages from npm
++++++++++++++++++++++++++++++++++++++

Dependencies:
+ npm:@tauri-apps/api 2.8.0
+ npm:@tauri-apps/plugin-opener 2.5.0

Dev dependencies:
+ npm:@tauri-apps/cli 2.8.4
+ npm:typescript 5.6.3
+ npm:vite 6.4.0
  mac@anonymous XDoc-Typora2 % deno task tauri dev

Task tauri tauri "dev"
Running BeforeDevCommand (`deno task dev`)
Running DevCommand (`cargo  run --no-default-features --color always --`)
Task dev vite
Error Failed to parse version `2` for crate `tauri`
Error Failed to parse version `2` for crate `tauri-plugin-opener`
Info Watching /Users/mac/XDoc-Typora2/src-tauri for changes...
Updating crates.io index
Fetch [===========>                     ] 56 complete; 6 pending
VITE v6.4.0  ready in 1084 ms

➜  Local:   http://localhost:1420/
Locking 495 packages to latest compatible versions
Adding toml v0.8.2 (available: v0.8.23)
Adding toml_datetime v0.6.3 (available: v0.6.11)
Adding toml_edit v0.20.2 (available: v0.20.7)
Downloaded pathdiff v0.2.3
Downloaded tauri-plugin-opener v2.5.0
Downloaded open v5.3.2
Downloaded syn v2.0.107
Downloaded 4 crates (382.8KiB) in 5.27s
Compiling proc-macro2 v1.0.101
Compiling unicode-ident v1.0.19
Compiling quote v1.0.41
Compiling libc v0.2.177
Compiling cfg-if v1.0.4
Compiling serde_core v1.0.228
Compiling zerocopy v0.8.27
Compiling itoa v1.0.15
Compiling memchr v2.7.6
Compiling smallvec v1.15.1
Compiling serde v1.0.228
Compiling find-msvc-tools v0.1.4
Compiling shlex v1.3.0
Compiling getrandom v0.2.16
Compiling cc v1.2.41
Compiling writeable v0.6.1
Compiling syn v2.0.107
Compiling ppv-lite86 v0.2.21
Compiling litemap v0.8.0
Compiling rand_core v0.6.4
Compiling icu_normalizer_data v2.0.0
Compiling stable_deref_trait v1.2.1
Compiling icu_properties_data v2.0.1
Compiling siphasher v1.0.1
Compiling ryu v1.0.20
Compiling fnv v1.0.7
Compiling rand_chacha v0.3.1
Compiling phf_shared v0.11.3
Compiling siphasher v0.3.11
Compiling utf8_iter v1.0.4
Compiling getrandom v0.1.16
Compiling objc2-exception-helper v0.1.1
Compiling rand v0.8.5
Compiling objc2 v0.6.3
Compiling byteorder v1.5.0
Compiling objc2-encode v4.1.0
Compiling serde_json v1.0.145
Compiling typeid v1.0.3
Compiling strsim v0.11.1
Compiling syn v1.0.109
Compiling ident_case v1.0.1
Compiling winnow v0.7.13
Compiling rand_core v0.5.1
Compiling synstructure v0.13.2
Compiling phf_generator v0.11.3
Compiling darling_core v0.21.3
Compiling log v0.4.28
Compiling toml_writer v1.0.4
Compiling erased-serde v0.4.8
Compiling toml_parser v1.0.4
Compiling thiserror v2.0.17
Compiling serde_derive v1.0.228
Compiling zerofrom-derive v0.1.6
Compiling yoke-derive v0.8.0
Compiling zerovec-derive v0.11.1
Compiling displaydoc v0.2.5
Compiling phf_macros v0.11.3
Compiling zerofrom v0.1.6
Compiling thiserror-impl v2.0.17
Compiling yoke v0.8.0
Compiling darling_macro v0.21.3
Compiling rand_chacha v0.2.2
Compiling zerovec v0.11.4
Compiling zerotrie v0.2.2
Compiling rand_pcg v0.2.1
Compiling phf_shared v0.8.0
Compiling bitflags v2.9.4
Compiling aho-corasick v1.1.3
Compiling unic-char-range v0.9.0
Compiling unic-common v0.9.0
Compiling tinystr v0.8.1
Compiling potential_utf v0.1.3
Compiling thiserror v1.0.69
Compiling parking_lot_core v0.9.12
Compiling icu_collections v2.0.0
Compiling icu_locale_core v2.0.0
Compiling proc-macro-hack v0.5.20+deprecated
Compiling regex-syntax v0.8.8
Compiling objc2-core-foundation v0.3.2
Compiling unic-ucd-version v0.9.0
Compiling unic-char-property v0.9.0
Compiling rand v0.7.3
Compiling darling v0.21.3
Compiling thiserror-impl v1.0.69
Compiling icu_provider v2.0.0
Compiling regex-automata v0.4.13
Compiling phf_shared v0.10.0
Compiling new_debug_unreachable v1.0.6
Compiling bytes v1.10.1
Compiling scopeguard v1.2.0
Compiling getrandom v0.3.4
Compiling alloc-no-stdlib v2.0.4
Compiling lock_api v0.4.14
Compiling phf_generator v0.10.0
Compiling alloc-stdlib v0.2.2
Compiling icu_properties v2.0.1
Compiling icu_normalizer v2.0.0
Compiling phf_generator v0.8.0
Compiling serde_with_macros v3.15.0
Compiling unic-ucd-ident v0.9.0
Compiling regex v1.12.2
Compiling phf_codegen v0.11.3
Compiling string_cache_codegen v0.5.4
Compiling anyhow v1.0.100
Compiling bitflags v1.3.2
Compiling precomputed-hash v0.1.1
Compiling mac v0.1.1
Compiling futf v0.1.5
Compiling idna_adapter v1.2.1
Compiling phf_macros v0.10.0
Compiling parking_lot v0.12.5
Compiling phf_codegen v0.8.0
Compiling http v1.3.1
Compiling markup5ever v0.14.1
Compiling brotli-decompressor v5.0.0
Compiling cssparser v0.29.6
Compiling toml_datetime v0.7.3
Compiling serde_spanned v1.0.3
Compiling semver v1.0.27
Compiling num-conv v0.1.0
Compiling percent-encoding v2.3.2
Compiling version_check v0.9.5
Compiling hashbrown v0.16.0
Compiling time-core v0.1.6
Compiling same-file v1.0.6
Compiling dtoa v1.0.10
Compiling autocfg v1.5.0
Compiling powerfmt v0.2.0
Compiling utf-8 v0.7.6
Compiling equivalent v1.0.2
Compiling dtoa-short v0.3.5
Compiling walkdir v2.5.0
Compiling form_urlencoded v1.2.2
Compiling deranged v0.5.4
Compiling indexmap v2.12.0
Compiling tendril v0.4.3
Compiling indexmap v1.9.3
Compiling phf v0.10.1
Compiling brotli v8.0.2
Compiling toml v0.9.8
Compiling string_cache v0.8.9
Compiling uuid v1.18.1
Compiling selectors v0.24.0
Compiling idna v1.1.0
Compiling phf v0.11.3
Compiling cssparser-macros v0.6.1
Compiling ctor v0.2.9
Compiling dunce v1.0.5
Compiling camino v1.2.1
Compiling glob v0.3.3
Compiling convert_case v0.4.0
Compiling nodrop v0.1.14
Compiling matches v0.1.10
Compiling servo_arc v0.2.0
Compiling url v2.5.7
Compiling derive_more v0.99.20
Compiling swift-rs v1.0.7
Compiling phf v0.8.0
Compiling block2 v0.6.2
Compiling match_token v0.1.0
Compiling serde_derive_internals v0.29.1
Compiling fxhash v0.2.1
Compiling hashbrown v0.12.3
Compiling schemars v0.8.22
Compiling objc2-foundation v0.3.2
Compiling html5ever v0.29.1
Compiling cfb v0.7.3
Compiling schemars_derive v0.8.22
Compiling jsonptr v0.6.3
Compiling cargo-platform v0.1.9
Compiling dyn-clone v1.0.20
Compiling base64 v0.21.7
Compiling serde-untagged v0.1.9
Compiling json-patch v3.0.1
Compiling cargo_metadata v0.19.2
Compiling kuchikiki v0.8.8-speedreader
Compiling infer v0.19.0
Compiling urlpattern v0.3.0
Compiling serde_with v3.15.0
Compiling option-ext v0.2.0
Compiling dirs-sys v0.5.0
Compiling typenum v1.19.0
Compiling dirs v6.0.0
Compiling generic-array v0.14.9
Compiling rustc_version v0.4.1
Compiling objc2-core-graphics v0.3.2
Compiling objc2-core-video v0.3.2
Compiling tauri-utils v2.7.0
Compiling objc2-quartz-core v0.3.2
Compiling objc2-core-data v0.3.2
Compiling objc2-cloud-kit v0.3.2
Compiling objc2-core-image v0.3.2
Compiling objc2-core-text v0.3.2
Compiling quick-xml v0.38.3
Compiling simd-adler32 v0.3.7
Compiling base64 v0.22.1
Compiling crc32fast v1.5.0
Compiling objc2-app-kit v0.3.2
Compiling embed-resource v3.0.6
Compiling time v0.3.44
Compiling adler2 v2.0.1
Compiling heck v0.5.0
Compiling miniz_oxide v0.8.9
Compiling tauri-winres v0.3.3


太好了，恭喜你成功安装和配置了 Tauri 项目！现在，你可以按照以下步骤运行你的 Tauri 应用：

### 1. 启动开发模式（桌面应用）

如果你只想运行桌面版本的应用，使用以下命令来启动开发模式：

```bash
deno task tauri dev
```

这将会：

* 启动开发服务器并打开一个新的窗口，显示你的 Tauri 应用。
* 支持热重载，也就是说，每次你修改代码时，Tauri 会自动更新界面。

### 2. 启动 Android 开发（如果你在做 Android 开发）

如果你正在做 Android 开发，并且想运行 Android 版本的 Tauri 应用，使用以下命令：

```bash
deno task tauri android dev
```

这将会启动 Android 模拟器或者将应用部署到连接的设备上（如果你已经配置了 Android Studio 和模拟器）。

### 3. 启动 iOS 开发（如果你在做 iOS 开发）

如果你正在做 iOS 开发，并且想运行 iOS 版本的 Tauri 应用，使用以下命令：

```bash
deno task tauri ios dev
```

这将会启动 Xcode 模拟器或连接的 iOS 设备，并在其中运行你的 Tauri 应用。

---

### 4. 构建并打包应用

当你完成开发，并准备将应用发布时，使用以下命令打包应用：

#### 对于桌面应用：

```bash
deno task tauri build
```

#### 对于 Android 应用：

```bash
deno task tauri android build
```

#### 对于 iOS 应用：

```bash
deno task tauri ios build
```

这将生成相应平台的安装文件或应用包，可以供分发和部署使用。

---

### 总结：

* **开发模式**：使用 `deno task tauri dev` 进行桌面开发，或者使用 `deno task tauri android dev` 和 `deno task tauri ios dev` 进行移动端开发。
* **打包应用**：使用 `deno task tauri build` 或者平台特定命令生成打包文件。

deno task tauri build -- --target aarch64-apple-darwin

deno task tauri build -- --target x86_64-apple-darwin

如果一切顺利，你应该能够看到 Tauri 应用在模拟器或者设备上运行！有任何问题，随时告诉我！

使用 Deno 官方命令安装插件
Deno 的 npm: 模块可以直接安装 npm 包：
deno add npm:@tauri-apps/plugin-shell
这会自动把依赖写入 deno.json 中。
⚠️ 你的模板已经在用 deno install 方式拉包，
所以更推荐用 deno add 而不是 npm install。