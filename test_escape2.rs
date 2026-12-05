use std::fs;

fn main() {
    // Correct escaping for Java: NOTIFICATION_MESSAGE.replace("\"", "\\\"")
    // First arg in Java source: "\"" (escaped quote)
    // Second arg in Java source: "\\\"" (escaped backslash + escaped quote)
    
    let first = "\\\"";      // Rust: \" → memory: \" → file: \"
    let second = "\\\\\\\""; // Rust: \\\" → memory: \\\" → file: \\\"
    
    let java_line = format!("                NOTIFICATION_MESSAGE.replace({}, {})", first, second);
    println!("Java line: {}", java_line);
    
    fs::write("TestJava.java", java_line).unwrap();
    println!("Written to file:");
    println!("{}", fs::read_to_string("TestJava.java").unwrap());
}
