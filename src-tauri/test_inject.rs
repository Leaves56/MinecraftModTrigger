use std::path::Path;

fn main() {
    let input_jar = Path::new("C:/Claude/Programs/fabric-test-env/mods/appleskin-fabric-mc26.1.2-3.0.10.jar");
    let output_jar = Path::new("C:/Claude/Programs/test_injected.jar");
    
    println!("Input JAR exists: {}", input_jar.exists());
    println!("Input JAR size: {}", std::fs::metadata(input_jar).unwrap().len());
}
