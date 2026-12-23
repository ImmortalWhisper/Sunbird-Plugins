fn main() {
    println!("cargo::rustc-check-cfg=cfg(sticker_upload)");
    let file = "../../.sunbird/wit/discord.wit";
    println!("cargo::rerun-if-changed={file}");
    if std::fs::read_to_string(file)
        .expect("Run build.ps1 first")
        .contains("create-guild-sticker:")
    {
        println!("cargo::rustc-cfg=sticker_upload");
    }
}
