import { evergreen } from "evergreen-sdk";
// 1. Standard Function Declaration
export async function authenticateUser(username) {
  return evergreen.__autoStep("authenticateUser", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 2
  }, async () => {
    // Simulate database delay to allow React to render the PENDING state over the websocket
    if (username.includes("test")) {
      dontRunMe();
    }
    await new Promise(resolve => evergreen.__autoStep("anonymous", {
      file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
      line: 7
    }, async () => setTimeout(resolve, 3000), {
      input: {
        resolve
      },
      children: [],
      apiCalls: [],
      __not_async: true,
      internal: true
    }));
    return {
      id: 1,
      name: username
    };
  }, {
    input: {
      username
    },
    children: ["dontRunMe"],
    apiCalls: [],
    __not_async: false,
    internal: false
  });
}

// 2. Arrow Function Expression (assigned to a variable)
export const fetchUserData = async user => {
  return evergreen.__autoStep("fetchUserData", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 12
  }, async () => {
    // Simulate network delay
    if (user.name.includes("test")) {
      dontRunThisEither();
    }
    await new Promise(resolve => evergreen.__autoStep("anonymous", {
      file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
      line: 17
    }, async () => setTimeout(resolve, 5000), {
      input: {
        resolve
      },
      children: [],
      apiCalls: [],
      __not_async: true,
      internal: true
    }));
    runThisFromFetchUserData();
    return {
      data: "secret data for " + user.name
    };
  }, {
    input: {
      user
    },
    children: ["dontRunThisEither", "runThisFromFetchUserData"],
    apiCalls: [],
    __not_async: false,
    internal: false
  });
};

// 3. Standard Function Expression (assigned to a variable)
export const processRequest = async function () {
  return evergreen.__autoStep("processRequest", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 23
  }, async () => {
    const user = await authenticateUser("alice");
    const data = await fetchUserData(user);
    await new Promise(resolve => evergreen.__autoStep("anonymous", {
      file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
      line: 26
    }, async () => setTimeout(resolve, 5000), {
      input: {
        resolve
      },
      children: [],
      apiCalls: [],
      __not_async: true,
      internal: true
    }));
    thisShouldBeRunFromProcessRequest(data);
    return data;
  }, {
    input: {},
    children: ["authenticateUser", "fetchUserData", "thisShouldBeRunFromProcessRequest"],
    apiCalls: [],
    __not_async: false,
    internal: false
  });
};
async function thisShouldBeRunFromProcessRequest(data) {
  return evergreen.__autoStep("thisShouldBeRunFromProcessRequest", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 31
  }, async () => {
    console.log("I should be run from processRequest");
    const newData = {
      name: data.data,
      age: 100
    };
    await new Promise(resolve => evergreen.__autoStep("anonymous", {
      file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
      line: 34
    }, async () => setTimeout(resolve, 5000), {
      input: {
        resolve
      },
      children: [],
      apiCalls: [],
      __not_async: true,
      internal: true
    }));
    goingDeeperNow(newData);
  }, {
    input: {
      data
    },
    children: ["goingDeeperNow"],
    apiCalls: [],
    __not_async: false,
    internal: false
  });
}
function goingDeeperNow(data) {
  return evergreen.__autoStep("goingDeeperNow", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 38
  }, async () => {
    console.log("I should be run from goingDeeperNow");
    if (data.name.includes("test")) {
      dontRunMeEvenThisDeeply();
    }
    andAnotherOne();
    throw new Error("YIKES!");
  }, {
    input: {
      data
    },
    children: ["dontRunMeEvenThisDeeply", "andAnotherOne"],
    apiCalls: [],
    __not_async: true,
    internal: false
  });
}
function andAnotherOne() {
  return evergreen.__autoStep("andAnotherOne", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 47
  }, async () => {
    console.log("I should be run from andAnotherOne");
  }, {
    input: {},
    children: [],
    apiCalls: [],
    __not_async: true,
    internal: false
  });
}
function dontRunMeEvenThisDeeply() {
  return evergreen.__autoStep("dontRunMeEvenThisDeeply", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 51
  }, async () => {
    console.log("I should not be run even this deeply");
  }, {
    input: {},
    children: [],
    apiCalls: [],
    __not_async: true,
    internal: false
  });
}
function runThisFromFetchUserData() {
  return evergreen.__autoStep("runThisFromFetchUserData", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 55
  }, async () => {
    console.log("I should be run from fetchUserData");
  }, {
    input: {},
    children: [],
    apiCalls: [],
    __not_async: true,
    internal: false
  });
}
function dontRunMe() {
  return evergreen.__autoStep("dontRunMe", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 59
  }, async () => {
    console.log("I should not be run");
  }, {
    input: {},
    children: [],
    apiCalls: [],
    __not_async: true,
    internal: false
  });
}
function dontRunThisEither() {
  return evergreen.__autoStep("dontRunThisEither", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 63
  }, async () => {
    console.log("I should not be run either");
  }, {
    input: {},
    children: [],
    apiCalls: [],
    __not_async: true,
    internal: false
  });
}
// jjjsdfgergwrgrgdtt