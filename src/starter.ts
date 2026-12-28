// @ts-nocheck
// Embedded CC0 starter motions. See assets/starter/LICENSES.txt.
import meta from "../assets/starter/catalog.json";
import license from "../assets/starter/LICENSES.txt";
import a0 from "../assets/starter/fold_arms.vrma";
import a1 from "../assets/starter/no.vrma";
import a2 from "../assets/starter/yes.vrma";
import a3 from "../assets/starter/walk.vrma";
import a4 from "../assets/starter/hello.vrma";
import a5 from "../assets/starter/cheer.vrma";
import a6 from "../assets/starter/neutral_idle.vrma";
import a7 from "../assets/starter/short_dance.vrma";
export const STARTER_CATALOG=meta;
export const STARTER_LICENSE=license;
export const STARTER_ASSETS=Object.fromEntries(meta.map((v,i)=>[v.id,[a0,a1,a2,a3,a4,a5,a6,a7][i]]));
