import { AppRegistry } from "react-native";
import App from "./App";
import appConfig from "./app.json";
import { installNativeVariant } from "./src/lib/app-variant";
import { logPerf, markPerf } from "./src/lib/dev-perf";

installNativeVariant();
markPerf("js-evaluated");
logPerf("js-evaluated");

AppRegistry.registerComponent(appConfig.name, () => App);
