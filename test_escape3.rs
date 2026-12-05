use std::fs;

fn main() {
    let first = "\\\"";      // Rust: \" → memory: two chars: backslash + quote
    let second = "\\\\\\\""; // Rust: \\\" → memory: three chars: backslash + backslash + quote
    
    println!("First arg bytes: {:?}", first.as_bytes());
    println!("Second arg bytes: {:?}", second.as_bytes());
    
    let java_line = format!("NOTIFICATION_MESSAGE.replace({}, {})", first, second);
    println!("Line bytes: {:?}", java_line.as_bytes());
    
    fs::write("TestJava.java", java_line).unwrap();
    let content = fs::read_to_string("TestJava.java").unwrap();
    println!("File bytes: {:?}", content.as_bytes());
}
