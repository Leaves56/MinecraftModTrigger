fn main() {
    // Test the exact escaping needed
    // Java needs: NOTIFICATION_MESSAGE.replace("\"", "\\\"")
    // In Java source: first arg = "\"" (quote), second arg = "\\\"" (backslash + escaped quote)
    
    // Rust string to produce first arg "\"" in output:
    let first = "\\\"";  // This is: escaped backslash + escaped quote = \" in memory
    println!("First arg Rust literal: {:?}", first);
    println!("First arg in memory: {}", first);
    
    // Rust string to produce second arg "\\\"" in output:
    let second = "\\\\\\\"";  // This is: escaped backslash x3 + escaped quote = \\\" in memory
    println!("Second arg Rust literal: {:?}", second);
    println!("Second arg in memory: {}", second);
    
    // Full line
    let line = format!("NOTIFICATION_MESSAGE.replace({}, {})", first, second);
    println!("Full line: {}", line);
}
