plugins { kotlin("jvm"); application }
kotlin { jvmToolchain(21) }
dependencies { implementation(project(":core")); implementation("com.microsoft.onnxruntime:onnxruntime:1.20.0") }
application { mainClass.set("DevServerKt") }
