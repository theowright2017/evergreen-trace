// 1. Standard Function Declaration
export async function authenticateUser(username) {
  // Simulate database delay to allow React to render the PENDING state over the websocket
  if (username.includes("test")) {
    dontRunMe();
  }
  await new Promise((resolve) => setTimeout(resolve, 3000));
  return { id: 1, name: username };
}

// 2. Arrow Function Expression (assigned to a variable)
export const fetchUserData = async (user) => {
  // Simulate network delay
  if (user.name.includes("test")) {
    dontRunThisEither();
  }
  await new Promise((resolve) => setTimeout(resolve, 5000));
  runThisFromFetchUserData();
  return { data: "secret data for " + user.name };
};

// 3. Standard Function Expression (assigned to a variable)
export const processRequest = async function () {
  const user = await authenticateUser("alice");
  const data = await fetchUserData(user);
  await new Promise((resolve) => setTimeout(resolve, 5000));
  thisShouldBeRunFromProcessRequest(data);
  return data;
};

async function thisShouldBeRunFromProcessRequest(data) {
  console.log("I should be run from processRequest");
  const newData = { name: data.data, age: 100 };
  await new Promise((resolve) => setTimeout(resolve, 5000));
  goingDeeperNow(newData);
}

function goingDeeperNow(data) {
  console.log("I should be run from goingDeeperNow");
  if (data.name.includes("test")) {
    dontRunMeEvenThisDeeply();
  }
  andAnotherOne();
  throw new Error("YIKES!");
}

function andAnotherOne() {
  console.log("I should be run from andAnotherOne");
}

function dontRunMeEvenThisDeeply() {
  console.log("I should not be run even this deeply");
}

function runThisFromFetchUserData() {
  console.log("I should be run from fetchUserData");
}

function dontRunMe() {
  console.log("I should not be run");
}

function dontRunThisEither() {
  console.log("I should not be run either");
}
// jjjsdfgergwrgrgdtt
