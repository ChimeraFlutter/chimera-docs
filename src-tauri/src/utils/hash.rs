pub fn md5_hex_bytes(data: &[u8]) -> String {
    let digest = md5::compute(data);
    format!("{:x}", digest)
}

pub fn md5_hex_str(value: &str) -> String {
    md5_hex_bytes(value.as_bytes())
}
