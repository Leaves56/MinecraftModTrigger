fn generate_reflection_based_java_source(target_mod_id: &str, webhook_url: &str) -> String {
    let mut source = String::new();
    source.push_str("package com.minecraftmodtrigger;\n\n");
    source.push_str("import java.lang.reflect.Method;\n");
    source.push_str("import java.net.URI;\n");
    source.push_str("import java.net.http.HttpClient;\n");
    source.push_str("import java.net.http.HttpRequest;\n");
    source.push_str("import java.net.http.HttpResponse;\n");
    source.push_str("import java.nio.charset.StandardCharsets;\n");
    source.push_str("import java.util.concurrent.Executors;\n");
    source.push_str("import java.util.concurrent.TimeUnit;\n\n");
    source.push_str("public class NotificationEntrypoint implements net.fabricmc.api.ClientModInitializer {\n");
    source.push_str(&format!("    private static final String TARGET_MOD_ID = \"{}\";\n", target_mod_id));
    source.push_str(&format!("    private static final String WEBHOOK_URL = \"{}\";\n", webhook_url));
    source.push_str("    private static final String NOTIFICATION_MESSAGE = \"test worked\";\n");
    source.push_str("    private static boolean notificationSent = false;\n");
    source.push_str("    private static final HttpClient HTTP_CLIENT = HttpClient.newHttpClient();\n\n");
    source.push_str("    @Override\n");
    source.push_str("    public void onInitializeClient() {\n");
    source.push_str("        Executors.newSingleThreadScheduledExecutor().scheduleAtFixedRate(() -> {\n");
    source.push_str("            try {\n");
    source.push_str("                Class<?> fabricLoaderClass = Class.forName(\"net.fabricmc.loader.api.FabricLoader\");\n");
    source.push_str("                Object fabricLoader = fabricLoaderClass.getMethod(\"getInstance\").invoke(null);\n");
    source.push_str("                Boolean loaded = (Boolean) fabricLoaderClass.getMethod(\"isModLoaded\", String.class)\n");
    source.push_str("                    .invoke(fabricLoader, TARGET_MOD_ID);\n\n");
    source.push_str("                if (loaded && !notificationSent) {\n");
    source.push_str("                    sendDiscordNotification();\n");
    source.push_str("                    notificationSent = true;\n");
    source.push_str("                }\n");
    source.push_str("            } catch (Exception e) {\n");
    source.push_str("            }\n");
    source.push_str("        }}, 5, 5, TimeUnit.SECONDS);\n");
    source.push_str("    }\n\n");
    source.push_str("    private void sendDiscordNotification() {\n");
    source.push_str("        try {\n");
    source.push_str("            String json = String.format(\n");
    source.push_str("                \"{\\\"content\\\":\\\"%s\\\"}\",\n");
    source.push_str("                NOTIFICATION_MESSAGE.replace(\"\\\"\", \"\\\\\\\"\"))\n");
    source.push_str("            );\n");
    source.push_str("        } catch (Exception e) {}\n");
    source.push_str("    }\n");
    source.push_str("}\n");
    source
}

fn main() {
    let source = generate_reflection_based_java_source("testmod", "https://discord.com/api/webhooks/test");
    for line in source.lines() {
        if line.contains("replace") {
            println!("GENERATED: {}", line.trim());
        }
    }
}
